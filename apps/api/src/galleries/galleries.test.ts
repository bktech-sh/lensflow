import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, clientToken, galleryCreated, galleryDetail, galleryListItem } from '@lensaflow/shared'
import { hashPassword } from '../auth/password.js'
import type { UserRecord } from '../auth/store.js'
import { makeTestApp, post } from '../auth/testing.js'
import { fakeDrive, GOOGLE_TOKEN, type FileSpec } from './test-helpers.js'
import { galleryPrefix } from '../storage/index.js'
import { PNG_1X1 } from './test-helpers.js'

const PASSWORD = 'kata-sandi-benar-123'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const user = (n: 'a' | 'b'): UserRecord => ({
  id: n === 'a' ? '11111111-1111-4111-8111-111111111111' : '33333333-3333-4333-8333-333333333333',
  email: `${n}@studio.test`,
  name: n.toUpperCase(),
  passwordHash: hash,
  googleSub: null,
  studioId: n === 'a' ? '22222222-2222-4222-8222-222222222222' : '44444444-4444-4444-8444-444444444444',
  studioName: `Studio ${n.toUpperCase()}`,
})

async function setup(files: Record<string, FileSpec> = { f1: {}, f2: {} }) {
  const drive = fakeDrive(files)
  const t = makeTestApp({ users: [user('a'), user('b')], driveFetch: drive.fetchFn })
  const tokenOf = async (n: 'a' | 'b') =>
    authSession.parse(await (await post(t.app, '/api/auth/login', { email: `${n}@studio.test`, password: PASSWORD })).json()).accessToken
  const A = await tokenOf('a')
  const B = await tokenOf('b')
  const req = (token: string | null, method: string, path: string, body?: unknown) =>
    t.app.request(path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const create = async (token: string, over: Record<string, unknown> = {}) => {
    const res = await req(token, 'POST', '/api/galleries', { title: 'Wedding Cila', driveFileIds: ['f1', 'f2'], driveAccessToken: GOOGLE_TOKEN, ...over })
    return res
  }
  return { ...t, drive, A, B, req, create }
}

describe('autentikasi', () => {
  it('semua rute galeri menolak permintaan tanpa token', async () => {
    const s = await setup()
    for (const [m, p] of [['GET', '/api/galleries'], ['POST', '/api/galleries'], ['GET', '/api/galleries/x'], ['POST', '/api/galleries/x/retry'], ['PATCH', '/api/galleries/x/access'], ['DELETE', '/api/galleries/x'], ['GET', '/api/galleries/x/img/0/thumb']] as const) {
      expect((await s.req(null, m, p, m === 'GET' ? undefined : {})).status, `${m} ${p}`).toBe(401)
    }
  })
})

describe('POST /api/galleries', () => {
  it('membuat galeri, memproses foto di latar belakang, lalu menyimpan thumbnail ke storage', async () => {
    const s = await setup({ f1: { name: 'IMG_001.jpg' }, f2: { name: 'IMG_002.jpg' } })
    const res = await s.create(s.A)
    expect(res.status).toBe(201)
    const created = galleryCreated.parse(await res.json())
    expect(clientToken.safeParse(created.clientToken).success).toBe(true)

    await s.processor.idle()
    const detail = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(detail.status).toBe('ready')
    expect(detail.progress).toEqual({ total: 2, ready: 2, failed: 0 })
    expect(detail.photos.map((p) => [p.position, p.name, p.status, p.width, p.height])).toEqual([
      [0, 'IMG_001.jpg', 'ready', 1, 1],
      [1, 'IMG_002.jpg', 'ready', 1, 1],
    ])
    expect([...s.storage.objects.keys()].sort()).toEqual([
      `galleries/${created.id}/0.jpg`, `galleries/${created.id}/0_t.jpg`,
      `galleries/${created.id}/1.jpg`, `galleries/${created.id}/1_t.jpg`,
    ])
    expect(s.storage.objects.get(`galleries/${created.id}/0.jpg`)?.contentType).toBe('image/png')
  })

  it('token Google tidak pernah disimpan atau dikembalikan', async () => {
    const s = await setup()
    const res = await s.create(s.A)
    const created = galleryCreated.parse(await res.json())
    await s.processor.idle()
    const detailText = await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).text()
    const listText = await (await s.req(s.A, 'GET', '/api/galleries')).text()
    const stored = JSON.stringify([[...s.galleryMem.galleries.values()], [...s.galleryMem.photos.values()]])
    for (const text of [JSON.stringify(created), detailText, listText, stored]) expect(text).not.toContain(GOOGLE_TOKEN)
  })

  it('membuang ID file ganda dan menjaga urutan', async () => {
    const s = await setup({ f1: {}, f2: {} })
    const created = galleryCreated.parse(await (await s.create(s.A, { driveFileIds: ['f2', 'f1', 'f2', 'f1'] })).json())
    await s.processor.idle()
    const d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.photos.map((p) => p.name)).toEqual(['f2.jpg', 'f1.jpg'])
  })

  it.each([
    ['judul kosong', { title: '  ' }],
    ['tanpa foto', { driveFileIds: [] }],
    ['lebih dari 2000 foto', { driveFileIds: Array.from({ length: 2001 }, (_, i) => `f${i}`) }],
    ['maxSelect negatif', { maxSelect: -1 }],
    ['tanpa token Google', { driveAccessToken: undefined }],
  ])('menolak permintaan tidak valid: %s', async (_n, over) => {
    const s = await setup()
    const res = await s.create(s.A, over)
    expect([400, 413]).toContain(res.status)
    expect(s.galleryMem.galleries.size).toBe(0)
  })

  it('membatasi galeri yang diproses bersamaan per studio, tapi tidak mengganggu studio lain', async () => {
    const hang = new Promise<Response>(() => undefined)
    const t = makeTestApp({ users: [user('a'), user('b')], driveFetch: (() => hang) as unknown as typeof fetch })
    const login = async (n: 'a' | 'b') =>
      authSession.parse(await (await post(t.app, '/api/auth/login', { email: `${n}@studio.test`, password: PASSWORD })).json()).accessToken
    const [A, B] = [await login('a'), await login('b')]
    const make = (token: string) =>
      t.app.request('/api/galleries', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'x', driveFileIds: ['f1'], driveAccessToken: GOOGLE_TOKEN }),
      })
    for (let i = 0; i < 3; i++) expect((await make(A)).status).toBe(201)
    expect((await make(A)).status).toBe(429)
    expect((await make(B)).status).toBe(201)
  })
})

describe('isolasi antar studio', () => {
  it('studio lain tidak bisa melihat, mencoba ulang, atau mendaftar galeri milik studio ini', async () => {
    const s = await setup()
    const created = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()

    const mine = await s.req(s.A, 'GET', `/api/galleries/${created.id}`)
    expect(mine.status).toBe(200)

    const theirs = await s.req(s.B, 'GET', `/api/galleries/${created.id}`)
    const missing = await s.req(s.B, 'GET', '/api/galleries/99999999-9999-4999-8999-999999999999')
    expect(theirs.status).toBe(404)
    // jawaban sama persis dengan galeri yang memang tidak ada
    expect(await theirs.json()).toEqual(await missing.json())

    expect((await s.req(s.B, 'POST', `/api/galleries/${created.id}/retry`, { driveAccessToken: GOOGLE_TOKEN })).status).toBe(404)
    expect(await (await s.req(s.B, 'GET', '/api/galleries')).json()).toEqual([])
    expect(((await (await s.req(s.A, 'GET', '/api/galleries')).json()) as unknown[]).length).toBe(1)
  })

  it('ID yang bukan UUID menjawab 404, bukan error server', async () => {
    const s = await setup()
    expect((await s.req(s.A, 'GET', '/api/galleries/bukan-uuid')).status).toBe(404)
    expect((await s.req(s.A, 'GET', "/api/galleries/1'%20or%20'1'='1")).status).toBe(404)
  })
})

describe('daftar galeri', () => {
  it('memuat progres, jumlah pilihan, dan perubahan sesudah dikirim; terbaru di atas', async () => {
    const s = await setup()
    const first = galleryCreated.parse(await (await s.create(s.A, { title: 'Pertama' })).json())
    const second = galleryCreated.parse(await (await s.create(s.A, { title: 'Kedua' })).json())
    await s.processor.idle()

    s.galleryMem.pick(first.id, [0, 1], true)
    s.galleryMem.pick(first.id, [0]) // berubah setelah dikirim
    const list = (await (await s.req(s.A, 'GET', '/api/galleries')).json()) as unknown[]
    const items = list.map((x) => galleryListItem.parse(x))
    expect(items.map((i) => i.title)).toEqual(['Kedua', 'Pertama'])
    const p = items.find((i) => i.id === first.id)!
    expect(p).toMatchObject({ total: 2, ready: 2, failed: 0, selectedCount: 1, changedSinceSubmit: true })
    expect(p.submittedAt).not.toBeNull()
    expect(items.find((i) => i.id === second.id)).toMatchObject({ selectedCount: 0, submittedAt: null, changedSinceSubmit: false })
  })
})

describe('kegagalan per foto', () => {
  it('foto yang gagal tidak menggagalkan galeri, pesannya jelas, dan bisa dicoba ulang', async () => {
    const s = await setup({ f1: {}, f2: { thumb: 'fail' } })
    const created = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    let d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.status).toBe('ready')
    expect(d.progress).toEqual({ total: 2, ready: 1, failed: 1 })
    expect(d.photos[1]).toMatchObject({ status: 'failed', error: 'thumbnail HTTP 404' })

    s.drive.files.f2 = {} // Drive sudah beres
    const retry = await s.req(s.A, 'POST', `/api/galleries/${created.id}/retry`, { driveAccessToken: GOOGLE_TOKEN })
    expect(retry.status).toBe(202)
    await s.processor.idle()
    d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.progress).toEqual({ total: 2, ready: 2, failed: 0 })

    // tidak ada yang gagal lagi
    expect((await s.req(s.A, 'POST', `/api/galleries/${created.id}/retry`, { driveAccessToken: GOOGLE_TOKEN })).status).toBe(409)
  })

  it('semua foto gagal: galeri ditandai gagal', async () => {
    const s = await setup({ f1: { meta: 404 } as FileSpec, f2: { thumb: 'none' } })
    const created = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    const d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.status).toBe('failed')
    expect(d.error).toBe('semua foto gagal diproses')
    expect(d.photos.map((p) => p.error)).toEqual(['file tidak ditemukan atau tidak bisa diakses', 'Drive belum membuat thumbnail untuk file ini'])
  })

  it('bukan foto ditolak dengan pesan yang jelas', async () => {
    const s = await setup({ f1: { mime: 'application/pdf' }, f2: {} })
    const created = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    const d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.photos[0]?.error).toBe('bukan file foto')
  })

  it('token Google kedaluwarsa: pesan menyuruh login ulang', async () => {
    const s = await setup()
    const res = await s.req(s.A, 'POST', '/api/galleries', { title: 'x', driveFileIds: ['f1'], driveAccessToken: 'token-kedaluwarsa-sudah-tidak-berlaku' })
    const created = galleryCreated.parse(await res.json())
    await s.processor.idle()
    const d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.photos[0]?.error).toMatch(/izin Google kedaluwarsa/)
  })

  it('thumbnail di host non-Google tidak pernah diambil dan token tidak bocor ke sana', async () => {
    const s = await setup({ f1: { thumb: 'evil' }, f2: {} })
    const created = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    const d = galleryDetail.parse(await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).json())
    expect(d.photos[0]).toMatchObject({ status: 'failed', error: 'alamat thumbnail tidak dikenali' })
    expect(s.drive.calls.some((c) => c.url.includes('evil.example'))).toBe(false)
    // token hanya pernah dikirim ke API Google
    for (const c of s.drive.calls.filter((c) => c.auth)) expect(new URL(c.url).hostname).toBe('www.googleapis.com')
  })

  it('error storage tidak bocor ke fotografer', async () => {
    const s = await setup()
    s.storage.put = async () => {
      throw new Error('AccessDenied: bucket rahasia-internal di akun 123456')
    }
    const created = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    const text = await (await s.req(s.A, 'GET', `/api/galleries/${created.id}`)).text()
    expect(text).toContain('gagal menyimpan foto')
    expect(text).not.toContain('rahasia-internal')
  })
})

describe('restart server', () => {
  it('galeri dan foto yang masih "processing" ditandai gagal agar tidak menggantung', async () => {
    const s = await setup()
    const g = await s.galleryMem.store.insertGallery(user('a').studioId, { title: 'x', maxSelect: null, clientToken: 't'.repeat(32) }, ['f1'])
    expect(await s.galleryMem.store.failInterrupted()).toEqual({ galleries: 1, photos: 1 })
    const full = await s.galleryMem.store.getForStudio(user('a').studioId, g.id)
    expect(full?.gallery.status).toBe('failed')
    expect(full?.photos[0]?.status).toBe('failed')
  })
})

describe('PATCH /api/galleries/:id/access', () => {
  const closed = async (s: Awaited<ReturnType<typeof setup>>, id: string, token = s.A) =>
    galleryDetail.parse(await (await s.req(token, 'GET', `/api/galleries/${id}`)).json()).accessClosed

  it('galeri baru terbuka; fotografer bisa menutup dan membuka lagi, terlihat di detail dan daftar', async () => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    expect(await closed(s, g.id)).toBe(false)

    const res = await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/access`, { closed: true })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ accessClosed: true })
    expect(await closed(s, g.id)).toBe(true)
    const list = galleryListItem.array().parse(await (await s.req(s.A, 'GET', '/api/galleries')).json())
    expect(list[0]?.accessClosed).toBe(true)

    expect((await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/access`, { closed: false })).status).toBe(200)
    expect(await closed(s, g.id)).toBe(false)
  })

  it('idempotent: menutup dua kali tidak menggeser waktu penutupan', async () => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/access`, { closed: true })
    const first = (await s.galleryMem.store.getForStudio('22222222-2222-4222-8222-222222222222', g.id))!.gallery.accessClosedAt
    s.advance(60_000)
    await new Promise((r) => setTimeout(r, 5))
    await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/access`, { closed: true })
    const second = (await s.galleryMem.store.getForStudio('22222222-2222-4222-8222-222222222222', g.id))!.gallery.accessClosedAt
    expect(second?.getTime()).toBe(first?.getTime())
  })

  it('menolak badan tidak valid', async () => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    for (const bad of [{}, { closed: 'ya' }, { closed: 1 }, null]) {
      expect((await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/access`, bad ?? undefined)).status).toBe(400)
    }
    expect(await closed(s, g.id)).toBe(false)
  })

  it('studio lain tidak bisa menutup atau membuka galeri ini, dan jawabannya sama dengan galeri yang tidak ada', async () => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    const foreign = await s.req(s.B, 'PATCH', `/api/galleries/${g.id}/access`, { closed: true })
    const missing = await s.req(s.B, 'PATCH', '/api/galleries/99999999-9999-4999-8999-999999999999/access', { closed: true })
    expect(foreign.status).toBe(404)
    expect(missing.status).toBe(404)
    expect(await foreign.json()).toEqual(await missing.json())
    expect(await closed(s, g.id)).toBe(false)
  })
})

describe('DELETE /api/galleries/:id', () => {
  const A_STUDIO = '22222222-2222-4222-8222-222222222222'
  const made = async (s: Awaited<ReturnType<typeof setup>>, token = s.A) => {
    const g = galleryCreated.parse(await (await s.create(token)).json())
    await s.processor.idle()
    return g
  }
  const keysOf = (s: Awaited<ReturnType<typeof setup>>, id: string) => [...s.storage.objects.keys()].filter((k) => k.startsWith(galleryPrefix(id)))

  it('menghapus galeri, foto, pilihan, dan semua gambar di storage; link klien jadi 404', async () => {
    const s = await setup()
    const g = await made(s)
    await s.app.request(`/api/s/${g.clientToken}/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selected: [0] }) })
    expect(keysOf(s, g.id).length).toBe(4)

    const res = await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(keysOf(s, g.id)).toEqual([])
    expect(await s.galleryMem.store.getForStudio(A_STUDIO, g.id)).toBeNull()
    expect((await s.req(s.A, 'GET', `/api/galleries/${g.id}`)).status).toBe(404)
    expect(galleryListItem.array().parse(await (await s.req(s.A, 'GET', '/api/galleries')).json())).toEqual([])
    expect((await s.app.request(`/api/s/${g.clientToken}`)).status).toBe(404)
    expect((await s.app.request(`/api/s/${g.clientToken}/img/0/thumb`)).status).toBe(404)
  })

  it('tidak menyentuh galeri lain, termasuk objek yang prefix-nya hanya mirip', async () => {
    const s = await setup()
    const g1 = await made(s)
    const g2 = await made(s)
    const lookalike = `galleries/${g1.id}0/0.jpg`
    await s.storage.put(lookalike, Buffer.from('x'), 'image/jpeg')
    await s.req(s.A, 'DELETE', `/api/galleries/${g1.id}`)
    expect(keysOf(s, g2.id).length).toBe(4)
    expect(s.storage.objects.has(lookalike)).toBe(true)
    expect((await s.req(s.A, 'GET', `/api/galleries/${g2.id}`)).status).toBe(200)
  })

  it('studio lain tidak bisa menghapus: 404 sama dengan galeri yang tidak ada, data dan gambar utuh', async () => {
    const s = await setup()
    const g = await made(s)
    const foreign = await s.req(s.B, 'DELETE', `/api/galleries/${g.id}`)
    const missing = await s.req(s.B, 'DELETE', '/api/galleries/99999999-9999-4999-8999-999999999999')
    expect(foreign.status).toBe(404)
    expect(missing.status).toBe(404)
    expect(await foreign.json()).toEqual(await missing.json())
    expect(keysOf(s, g.id).length).toBe(4)
    expect((await s.req(s.A, 'GET', `/api/galleries/${g.id}`)).status).toBe(200)
  })

  it('galeri yang masih diproses tidak bisa dihapus (409), tanpa menghapus apa pun', async () => {
    const s = await setup()
    const g = await made(s)
    await s.galleryMem.store.updateGallery(g.id, { status: 'processing' })
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)).status).toBe(409)
    expect(keysOf(s, g.id).length).toBe(4)
    await s.galleryMem.store.updateGallery(g.id, { status: 'ready' })
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)).status).toBe(204)
  })

  it('galeri gagal atau ditutup tetap bisa dihapus', async () => {
    const s = await setup()
    const g = await made(s)
    await s.galleryMem.store.updateGallery(g.id, { status: 'failed', accessClosedAt: new Date() })
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)).status).toBe(204)
  })

  it('bila storage gagal: 502 tanpa membocorkan detail, baris DB tetap ada, dan hapus bisa diulang', async () => {
    const s = await setup()
    const g = await made(s)
    const real = s.storage.deletePrefix.bind(s.storage)
    s.storage.deletePrefix = async () => {
      throw new Error('r2 putus: rahasia-bucket-internal')
    }
    const res = await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)
    expect(res.status).toBe(502)
    expect(await res.text()).not.toContain('rahasia-bucket-internal')
    expect(await s.galleryMem.store.getForStudio(A_STUDIO, g.id)).not.toBeNull()
    expect(keysOf(s, g.id).length).toBe(4)

    s.storage.deletePrefix = real
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)).status).toBe(204)
    expect(keysOf(s, g.id)).toEqual([])
  })

  it('menghapus dua kali: yang kedua 404, bukan error', async () => {
    const s = await setup()
    const g = await made(s)
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)).status).toBe(204)
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${g.id}`)).status).toBe(404)
  })

  it('id yang bukan UUID ditolak 404', async () => {
    const s = await setup()
    expect((await s.req(s.A, 'DELETE', '/api/galleries/bukan-uuid')).status).toBe(404)
    expect((await s.req(s.A, 'DELETE', '/api/galleries/..%2F..')).status).toBe(404)
  })
})

describe('GET /api/galleries/:id/img/:n/:size (pratinjau fotografer)', () => {
  it('menyajikan thumbnail dan versi besar untuk pemilik galeri, walau akses klien ditutup', async () => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    expect((await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/access`, { closed: true })).status).toBe(200)
    for (const size of ['thumb', 'full']) {
      const res = await s.req(s.A, 'GET', `/api/galleries/${g.id}/img/1/${size}`)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('image/png')
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(Buffer.from(await res.arrayBuffer()).equals(PNG_1X1)).toBe(true)
    }
  })

  it('studio lain mendapat 404 yang sama dengan galeri atau foto yang tidak ada', async () => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    const theirs = await s.req(s.B, 'GET', `/api/galleries/${g.id}/img/0/thumb`)
    const noGallery = await s.req(s.B, 'GET', '/api/galleries/99999999-9999-4999-8999-999999999999/img/0/thumb')
    const noPhoto = await s.req(s.A, 'GET', `/api/galleries/${g.id}/img/9/thumb`)
    expect(theirs.status).toBe(404)
    const body = await theirs.json()
    expect(body).toEqual(await noGallery.json())
    expect(body).toEqual(await noPhoto.json())
  })

  it.each([['/img/-1/thumb'], ['/img/abc/thumb'], ['/img/0/original'], ['/img/0/..%2F..%2Fsecret'], ['/img/01234567/thumb']])('menolak %s dengan 404', async (suffix) => {
    const s = await setup()
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    expect((await s.req(s.A, 'GET', `/api/galleries/${g.id}${suffix}`)).status).toBe(404)
  })

  it('foto yang gagal diproses dan berkas yang bukan gambar tidak disajikan', async () => {
    const s = await setup({ f1: {}, f2: { thumb: 'fail' } })
    const g = galleryCreated.parse(await (await s.create(s.A)).json())
    await s.processor.idle()
    expect((await s.req(s.A, 'GET', `/api/galleries/${g.id}/img/1/thumb`)).status).toBe(404)
    // Sisa berkas gambar milik foto yang gagal tetap tidak boleh disajikan: yang menentukan adalah status foto.
    s.storage.objects.set(`galleries/${g.id}/1_t.jpg`, { body: PNG_1X1, contentType: 'image/png' })
    expect((await s.req(s.A, 'GET', `/api/galleries/${g.id}/img/1/thumb`)).status).toBe(404)
    s.storage.objects.set(`galleries/${g.id}/0_t.jpg`, { body: Buffer.from('<script>alert(1)</script>'), contentType: 'text/html' })
    expect((await s.req(s.A, 'GET', `/api/galleries/${g.id}/img/0/thumb`)).status).toBe(404)
  })
})
