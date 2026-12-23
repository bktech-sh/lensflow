import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, clientGalleryView, galleryCreated, galleryDetail, selectionResult } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import type { UserRecord } from '../auth/store.js'
import { makeTestApp, post } from '../auth/testing.js'
import { API_KEY, fakeDrive, folderLinkFor, PNG_1X1 } from './test-helpers.js'

const PASSWORD = 'kata-sandi-benar-123'
const STUDIO = '22222222-2222-4222-8222-222222222222'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const owner = (): UserRecord => ({
  id: '11111111-1111-4111-8111-111111111111', email: 'a@studio.test', name: 'A', passwordHash: hash,
  googleSub: null, studioId: STUDIO, studioName: 'Studio Cila',
})

async function setup(files: Record<string, { name?: string; thumb?: 'fail' | 'none' }> = { f0: { name: 'IMG_000.jpg' }, f1: { name: 'IMG_001.jpg' }, f2: { name: 'IMG_002.jpg' }, f3: { name: 'IMG_003.jpg' } }) {
  const drive = fakeDrive(files)
  const t = makeTestApp({ driveApiKey: API_KEY, users: [owner()], driveFetch: drive.fetchFn })
  t.galleryMem.setStudioName(STUDIO, 'Studio Cila')
  const A = authSession.parse(await (await post(t.app, '/api/auth/login', { email: 'a@studio.test', password: PASSWORD })).json()).accessToken
  const make = async (over: Record<string, unknown> = {}) => {
    const res = await t.app.request('/api/galleries', {
      method: 'POST',
      headers: { Authorization: `Bearer ${A}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Wedding Cila', folderLink: folderLinkFor(Object.keys(files)), ...over }),
    })
    const created = galleryCreated.parse(await res.json())
    await t.processor.idle()
    return created
  }
  const get = (p: string) => t.app.request(p)
  const put = (token: string, selected: unknown) =>
    t.app.request(`/api/s/${token}/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selected }) })
  const submit = (token: string) => t.app.request(`/api/s/${token}/submit`, { method: 'POST' })
  return { ...t, A, make, get, put, submit }
}

describe('GET /api/s/:token', () => {
  it('menampilkan galeri untuk klien tanpa membocorkan nama file, ID Drive, atau ID internal', async () => {
    const s = await setup()
    const g = await s.make({ maxSelect: 3 })
    const res = await s.get(`/api/s/${g.clientToken}`)
    expect(res.status).toBe(200)
    const text = await res.text()
    const view = clientGalleryView.parse(JSON.parse(text))
    expect(view).toMatchObject({ title: 'Wedding Cila', studio: 'Studio Cila', status: 'ready', maxSelect: 3, selected: [], submittedAt: null, changedSinceSubmit: false })
    expect(view.photos.map((p) => p.n)).toEqual([0, 1, 2, 3])
    expect(view.progress).toEqual({ total: 4, ready: 4, failed: 0 })
    for (const secret of ['IMG_00', 'f0', STUDIO, g.id, API_KEY, 'driveFileId']) expect(text, secret).not.toContain(secret)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-robots-tag')).toMatch(/noindex/)
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
  })

  it('hanya foto yang siap yang ditampilkan', async () => {
    const s = await setup({ f0: {}, f1: { thumb: 'fail' }, f2: {} })
    const g = await s.make()
    const view = clientGalleryView.parse(await (await s.get(`/api/s/${g.clientToken}`)).json())
    expect(view.photos.map((p) => p.n)).toEqual([0, 2])
    expect(view.progress).toEqual({ total: 3, ready: 2, failed: 1 })
  })

  it('token tidak dikenal atau berbentuk salah menjawab 404 yang sama', async () => {
    const s = await setup()
    await s.make()
    const unknown = await s.get(`/api/s/${'x'.repeat(32)}`)
    const malformed = await s.get('/api/s/pendek')
    expect(unknown.status).toBe(404)
    expect(malformed.status).toBe(404)
    expect(await unknown.json()).toEqual(await malformed.json())
  })

  it('menebak token dibatasi per IP: setelah 30 tebakan salah, semua dijawab 429 (juga untuk token yang benar)', async () => {
    const s = await setup()
    const g = await s.make()
    for (let i = 0; i < 30; i++) expect((await s.get(`/api/s/${'y'.repeat(31)}${i % 10}`)).status).toBe(404)
    expect((await s.get(`/api/s/${'z'.repeat(32)}`)).status).toBe(429)
    expect((await s.get(`/api/s/${g.clientToken}/`)).status).toBe(404) // path berbeda, bukan jalur valid
    s.advance(16 * 60 * 1000)
    expect((await s.get(`/api/s/${g.clientToken}`)).status).toBe(200)
  })

  it('membuka banyak foto (200 gambar) tidak memicu pembatasan', async () => {
    const s = await setup()
    const g = await s.make()
    for (let i = 0; i < 200; i++) expect((await s.get(`/api/s/${g.clientToken}/img/${i % 4}/thumb`)).status).toBe(200)
  })
})

describe('GET /api/s/:token/img/:n/:size', () => {
  it('menyajikan thumbnail dan versi besar dengan content-type dari isi file', async () => {
    const s = await setup()
    const g = await s.make()
    for (const size of ['thumb', 'full']) {
      const res = await s.get(`/api/s/${g.clientToken}/img/1/${size}`)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('image/png')
      expect(res.headers.get('cache-control')).toBe('private, max-age=86400')
      expect(res.headers.get('cross-origin-resource-policy')).toBe('same-site')
      expect(Buffer.from(await res.arrayBuffer()).equals(PNG_1X1)).toBe(true)
    }
  })

  it.each([['/img/9/thumb'], ['/img/-1/thumb'], ['/img/abc/thumb'], ['/img/1/original'], ['/img/1/..%2F..%2Fsecret'], ['/img/01234567/thumb']])('menolak %s dengan 404', async (suffix) => {
    const s = await setup()
    const g = await s.make()
    expect((await s.get(`/api/s/${g.clientToken}${suffix}`)).status).toBe(404)
  })

  it('foto yang gagal diproses tidak bisa diminta; token galeri lain tidak membuka gambar galeri ini', async () => {
    const s = await setup({ f0: {}, f1: { thumb: 'fail' } })
    const g1 = await s.make()
    expect((await s.get(`/api/s/${g1.clientToken}/img/1/thumb`)).status).toBe(404)
    const g2 = await s.make({ folderLink: folderLinkFor(['f0']) })
    // g2 hanya punya foto 0; foto 1 milik g1 tidak terjangkau lewat token g2
    expect((await s.get(`/api/s/${g2.clientToken}/img/1/thumb`)).status).toBe(404)
    expect((await s.get(`/api/s/${g2.clientToken}/img/0/thumb`)).status).toBe(200)
  })

  it('berkas storage yang bukan gambar tidak disajikan', async () => {
    const s = await setup()
    const g = await s.make()
    s.storage.objects.set(`galleries/${g.id}/2_t.jpg`, { body: Buffer.from('<script>alert(1)</script>'), contentType: 'text/html' })
    expect((await s.get(`/api/s/${g.clientToken}/img/2/thumb`)).status).toBe(404)
  })
})

describe('PUT /api/s/:token/selection', () => {
  it('menyimpan pilihan terurut tanpa duplikat, dan mengganti seluruhnya pada simpanan berikutnya', async () => {
    const s = await setup()
    const g = await s.make()
    let res = await s.put(g.clientToken, [3, 1, 1, 0])
    expect(res.status).toBe(200)
    expect(selectionResult.parse(await res.json())).toEqual({ selected: [0, 1, 3], submittedAt: null, changedSinceSubmit: false })
    res = await s.put(g.clientToken, [2])
    expect(selectionResult.parse(await res.json()).selected).toEqual([2])
    expect(clientGalleryView.parse(await (await s.get(`/api/s/${g.clientToken}`)).json()).selected).toEqual([2])
    res = await s.put(g.clientToken, [])
    expect(selectionResult.parse(await res.json()).selected).toEqual([])
  })

  it('batas pilihan ditegakkan di server', async () => {
    const s = await setup()
    const g = await s.make({ maxSelect: 2 })
    expect((await s.put(g.clientToken, [0, 1])).status).toBe(200)
    const over = await s.put(g.clientToken, [0, 1, 2])
    expect(over.status).toBe(422)
    expect(await over.json()).toMatchObject({ max: 2 })
    // pilihan lama tetap utuh
    expect(clientGalleryView.parse(await (await s.get(`/api/s/${g.clientToken}`)).json()).selected).toEqual([0, 1])
    // duplikat tidak dihitung dua kali
    expect((await s.put(g.clientToken, [0, 0, 1, 1])).status).toBe(200)
  })

  it.each([[[99]], [[-1]], [[1.5]], [['1']], ['bukan array'], [null]])('menolak masukan tidak valid %j', async (bad) => {
    const s = await setup()
    const g = await s.make()
    expect([400]).toContain((await s.put(g.clientToken, bad)).status)
    expect(clientGalleryView.parse(await (await s.get(`/api/s/${g.clientToken}`)).json()).selected).toEqual([])
  })

  it('tidak bisa memilih foto yang gagal diproses', async () => {
    const s = await setup({ f0: {}, f1: { thumb: 'fail' } })
    const g = await s.make()
    expect((await s.put(g.clientToken, [1])).status).toBe(400)
  })

  it('galeri yang belum siap menolak pilihan dengan 409', async () => {
    const s = await setup()
    const g = await s.make()
    await s.galleryMem.store.updateGallery(g.id, { status: 'processing' })
    expect((await s.put(g.clientToken, [0])).status).toBe(409)
  })

  it('token tidak dikenal 404, dan pilihan satu galeri tidak mempengaruhi galeri lain', async () => {
    const s = await setup()
    const g1 = await s.make()
    const g2 = await s.make()
    expect((await s.put('q'.repeat(32), [0])).status).toBe(404)
    await s.put(g1.clientToken, [0, 1])
    expect(clientGalleryView.parse(await (await s.get(`/api/s/${g2.clientToken}`)).json()).selected).toEqual([])
  })

  it('membatasi laju perubahan per galeri (120 per menit)', async () => {
    const s = await setup()
    const g = await s.make()
    for (let i = 0; i < 120; i++) expect((await s.put(g.clientToken, [i % 4])).status).toBe(200)
    expect((await s.put(g.clientToken, [0])).status).toBe(429)
    s.advance(61_000)
    expect((await s.put(g.clientToken, [0])).status).toBe(200)
  })

  it('menolak body terlalu besar', async () => {
    const s = await setup()
    const g = await s.make()
    expect((await s.put(g.clientToken, Array.from({ length: 20_000 }, (_, i) => i))).status).toBe(413)
  })
})

describe('POST /api/s/:token/submit', () => {
  it('tanpa pilihan ditolak; setelah memilih, terkirim; mengubah pilihan menandai perubahan; kirim ulang menyamakan', async () => {
    const s = await setup()
    const g = await s.make()
    expect((await s.submit(g.clientToken)).status).toBe(400)

    await s.put(g.clientToken, [0, 2])
    const sent = selectionResult.parse(await (await s.submit(g.clientToken)).json())
    expect(sent.selected).toEqual([0, 2])
    expect(sent.submittedAt).toBe(s.clock.t.toISOString())
    expect(sent.changedSinceSubmit).toBe(false)

    s.advance(60_000)
    const changed = selectionResult.parse(await (await s.put(g.clientToken, [0, 3])).json())
    expect(changed).toMatchObject({ selected: [0, 3], changedSinceSubmit: true })
    expect(changed.submittedAt).toBe(sent.submittedAt) // waktu kirim terakhir tidak berubah sampai dikirim ulang

    // kembali ke pilihan yang sama dengan yang dikirim = tidak ada perubahan
    expect(selectionResult.parse(await (await s.put(g.clientToken, [2, 0])).json()).changedSinceSubmit).toBe(false)

    await s.put(g.clientToken, [1])
    const resent = selectionResult.parse(await (await s.submit(g.clientToken)).json())
    expect(resent).toMatchObject({ selected: [1], changedSinceSubmit: false })
    expect(resent.submittedAt).toBe(s.clock.t.toISOString())
  })

  it('galeri yang belum siap tidak bisa dikirim', async () => {
    const s = await setup()
    const g = await s.make()
    await s.put(g.clientToken, [0])
    await s.galleryMem.store.updateGallery(g.id, { status: 'processing' })
    expect((await s.submit(g.clientToken)).status).toBe(409)
  })
})

describe('terlihat oleh fotografer', () => {
  it('pilihan, kiriman, dan perubahan muncul di detail dan daftar galeri', async () => {
    const s = await setup()
    const g = await s.make()
    await s.put(g.clientToken, [0, 1])
    await s.submit(g.clientToken)
    await s.put(g.clientToken, [1, 3])
    const auth = { headers: { Authorization: `Bearer ${s.A}` } }
    const detail = galleryDetail.parse(await (await s.app.request(`/api/galleries/${g.id}`, auth)).json())
    expect(detail.submittedPositions).toEqual([0, 1])
    expect(detail.selectionUpdatedAt).toEqual(expect.any(String))
    expect(detail.changedSinceSubmit).toBe(true)
    expect(detail.photos.filter((p) => p.selected).map((p) => p.name)).toEqual(['IMG_001.jpg', 'IMG_003.jpg'])
    const list = (await (await s.app.request('/api/galleries', auth)).json()) as Array<{ selectedCount: number; changedSinceSubmit: boolean }>
    expect(list[0]).toMatchObject({ selectedCount: 2, changedSinceSubmit: true })
  })
})

describe('akses ditutup fotografer', () => {
  const close = (s: Awaited<ReturnType<typeof setup>>, id: string, closed: boolean) =>
    s.app.request(`/api/galleries/${id}/access`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${s.A}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ closed }),
    })

  it('semua rute klien menolak dengan 403 yang sama, tanpa membocorkan isi', async () => {
    const s = await setup()
    const g = await s.make({ maxSelect: 3 })
    await s.put(g.clientToken, [0])
    await close(s, g.id, true)

    const t = g.clientToken
    const responses = [await s.get(`/api/s/${t}`), await s.get(`/api/s/${t}/img/0/thumb`), await s.get(`/api/s/${t}/img/0/full`), await s.put(t, [1]), await s.submit(t)]
    for (const r of responses) {
      expect(r.status).toBe(403)
      const text = await r.text()
      expect(JSON.parse(text)).toEqual({ error: 'akses galeri ditutup', closed: true })
      for (const secret of ['Wedding Cila', 'Studio Cila', 'IMG_00']) expect(text).not.toContain(secret)
    }
  })

  it('pilihan tidak berubah selama ditutup, dan utuh saat dibuka lagi', async () => {
    const s = await setup()
    const g = await s.make()
    await s.put(g.clientToken, [0, 2])
    await close(s, g.id, true)
    await s.put(g.clientToken, [1, 3]) // ditolak
    await s.submit(g.clientToken) // ditolak
    await close(s, g.id, false)
    const view = clientGalleryView.parse(await (await s.get(`/api/s/${g.clientToken}`)).json())
    expect(view.selected).toEqual([0, 2])
    expect(view.submittedAt).toBeNull()
    expect((await s.get(`/api/s/${g.clientToken}/img/0/thumb`)).status).toBe(200)
  })

  it('menutup satu galeri tidak mempengaruhi galeri lain', async () => {
    const s = await setup()
    const g1 = await s.make()
    const g2 = await s.make()
    await close(s, g1.id, true)
    expect((await s.get(`/api/s/${g1.clientToken}`)).status).toBe(403)
    expect((await s.get(`/api/s/${g2.clientToken}`)).status).toBe(200)
  })

  it('fotografer tetap bisa melihat pilihan di galeri yang ditutup', async () => {
    const s = await setup()
    const g = await s.make()
    await s.put(g.clientToken, [1])
    await close(s, g.id, true)
    const detail = galleryDetail.parse(await (await s.app.request(`/api/galleries/${g.id}`, { headers: { Authorization: `Bearer ${s.A}` } })).json())
    expect(detail.accessClosed).toBe(true)
    expect(detail.photos.filter((p) => p.selected).map((p) => p.position)).toEqual([1])
  })

  it('token tak dikenal tetap 404 (penutupan tidak membuka celah menebak token)', async () => {
    const s = await setup()
    await s.make()
    expect((await s.get(`/api/s/${'k'.repeat(32)}`)).status).toBe(404)
  })
})
