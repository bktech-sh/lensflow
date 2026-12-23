import { describe, expect, it } from 'vitest'
import { describeExpansion, DriveError, expandSelection, isImageFile, MAX_PHOTOS, type PickedDoc } from './drive.js'

type F = { id: string; name: string; mimeType: string }
const FOLDER = 'application/vnd.google-apps.folder'
const file = (id: string, name: string, mimeType = 'image/jpeg'): F => ({ id, name, mimeType })
const folder = (id: string): F => ({ id, name: id, mimeType: FOLDER })

/** Drive palsu: peta ID folder ke isinya, dengan paginasi per `perPage`. */
function fakeDrive(tree: Record<string, F[]>, perPage = 1000, failWith?: number) {
  const calls: string[] = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const u = new URL(url)
    calls.push(u.searchParams.get('q')!)
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    if (failWith) return new Response('{}', { status: failWith })
    const parent = /'([^']+)' in parents/.exec(u.searchParams.get('q')!)![1]!
    const all = tree[parent] ?? []
    const start = Number(u.searchParams.get('pageToken') ?? 0)
    const slice = all.slice(start, start + perPage)
    const next = start + perPage < all.length ? { nextPageToken: String(start + perPage) } : {}
    return new Response(JSON.stringify({ files: slice, ...next }), { status: 200 })
  }) as unknown as typeof fetch
  return { fetchFn, calls }
}

describe('isImageFile', () => {
  it('menerima gambar dari tipe MIME maupun ekstensi, menolak RAW dan dokumen', () => {
    expect(isImageFile({ mimeType: 'image/png' })).toBe(true)
    expect(isImageFile({ mimeType: 'application/octet-stream', name: 'IMG_1.JPG' })).toBe(true)
    expect(isImageFile({ mimeType: 'image/x-sony-arw', name: 'A.ARW' })).toBe(false)
    expect(isImageFile({ mimeType: 'application/pdf', name: 'a.pdf' })).toBe(false)
  })
})

describe('expandSelection', () => {
  it('foto langsung dari Picker masuk apa adanya, tanpa memanggil Drive', async () => {
    const d = fakeDrive({})
    const r = await expandSelection([{ id: 'a', mimeType: 'image/jpeg' }, { id: 'b', mimeType: 'image/png' }], 'tok', d.fetchFn)
    expect(r.ids).toEqual(['a', 'b'])
    expect(d.calls).toHaveLength(0)
  })

  it('membuka folder dan subfolder, menyaring non-gambar, dan menghitung yang dilewati', async () => {
    const d = fakeDrive({
      root: [file('1', 'a.jpg'), file('2', 'b.ARW', 'image/x-sony-arw'), folder('sub'), file('3', 'c.txt', 'text/plain')],
      sub: [file('4', 'd.png', 'image/png'), file('5', 'e.ARW', 'image/x-sony-arw')],
    })
    const r = await expandSelection([{ id: 'root', mimeType: FOLDER }], 'tok', d.fetchFn)
    expect(r.ids).toEqual(['1', '4'])
    expect(r).toMatchObject({ folders: 1, files: 5, tooDeep: 0, skipped: { ARW: 2, TXT: 1 } })
  })

  it('mengikuti halaman berikutnya', async () => {
    const files = Array.from({ length: 7 }, (_, i) => file(`p${i}`, `${i}.jpg`))
    const d = fakeDrive({ root: files }, 3)
    const r = await expandSelection([{ id: 'root', mimeType: FOLDER }], 'tok', d.fetchFn)
    expect(r.ids).toHaveLength(7)
    expect(d.calls).toHaveLength(3)
  })

  it('berhenti di kedalaman 3 dan mencatat subfolder yang tidak dibuka', async () => {
    const d = fakeDrive({ l1: [folder('l2')], l2: [folder('l3')], l3: [folder('l4'), file('x', 'x.jpg')], l4: [file('y', 'y.jpg')] })
    const r = await expandSelection([{ id: 'l1', mimeType: FOLDER }], 'tok', d.fetchFn)
    expect(r.ids).toEqual(['x'])
    expect(r.tooDeep).toBe(1)
  })

  it('tanpa duplikat bila foto yang sama dipilih dua kali', async () => {
    const d = fakeDrive({ root: [file('1', 'a.jpg')] })
    const docs: PickedDoc[] = [{ id: '1', mimeType: 'image/jpeg' }, { id: 'root', mimeType: FOLDER }]
    expect((await expandSelection(docs, 'tok', d.fetchFn)).ids).toEqual(['1'])
  })

  it('berhenti mengunjungi folder setelah melewati batas foto', async () => {
    const big = Array.from({ length: MAX_PHOTOS + 5 }, (_, i) => file(`p${i}`, `${i}.jpg`))
    const d = fakeDrive({ root: big, other: [file('z', 'z.jpg')] }, 1000)
    const r = await expandSelection([{ id: 'root', mimeType: FOLDER }, { id: 'other', mimeType: FOLDER }], 'tok', d.fetchFn)
    expect(r.overLimit).toBe(true)
    expect(d.calls.some((q) => q.includes("'other'"))).toBe(false)
  })

  it('galat Drive dilaporkan dengan pesan yang bisa dipahami', async () => {
    const d = fakeDrive({}, 1000, 401)
    const err = await expandSelection([{ id: 'root', mimeType: FOLDER }], 'tok', d.fetchFn).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DriveError)
    expect((err as DriveError).status).toBe(401)
    expect((err as DriveError).message).toMatch(/Pilih ulang/)
  })

  it('menolak ID folder yang mengandung karakter berbahaya (tidak masuk ke query Drive)', async () => {
    const d = fakeDrive({})
    await expect(expandSelection([{ id: "x' or '1'='1", mimeType: FOLDER }], 'tok', d.fetchFn)).rejects.toBeInstanceOf(DriveError)
    expect(d.calls).toHaveLength(0)
  })
})

describe('describeExpansion', () => {
  const base = { ids: [], folders: 0, files: 0, tooDeep: 0, skipped: {}, overLimit: false }
  it('menjelaskan hasil kosong dan file yang dilewati', () => {
    expect(describeExpansion(base)).toMatch(/Tidak ada isi yang terbaca/)
    expect(describeExpansion({ ...base, files: 24, skipped: { ARW: 24 } })).toMatch(/24 × ARW/)
    expect(describeExpansion({ ...base, files: 3, ids: ['a'] })).toBe('')
  })
})
