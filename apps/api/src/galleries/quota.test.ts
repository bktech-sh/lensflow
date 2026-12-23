import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, galleryCreated, studioUsage } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import type { UserRecord } from '../auth/store.js'
import { makeTestApp, post } from '../auth/testing.js'
import { API_KEY, fakeDrive, folderLinkFor } from './test-helpers.js'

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
const STUDIO_A = user('a').studioId

async function setup() {
  const t = makeTestApp({ driveApiKey: API_KEY, users: [user('a'), user('b')], driveFetch: fakeDrive({}).fetchFn })
  const tokenOf = async (n: 'a' | 'b') => authSession.parse(await (await post(t.app, '/api/auth/login', { email: `${n}@studio.test`, password: PASSWORD })).json()).accessToken
  const A = await tokenOf('a')
  const B = await tokenOf('b')
  const req = (token: string | null, method: string, path: string, body?: unknown) =>
    t.app.request(path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const ids = (n: number, tag = 'f') => Array.from({ length: n }, (_, i) => `${tag}${i}`)
  /** Buat galeri lalu tunggu pemrosesannya selesai, supaya batas "3 galeri diproses bersamaan" tidak ikut campur. */
  const create = async (token: string, photos = 2, over: Record<string, unknown> = {}) => {
    const res = await req(token, 'POST', '/api/galleries', { title: 'Galeri', folderLink: folderLinkFor(ids(photos)), ...over })
    await t.processor.idle()
    return res
  }
  const usage = async (token: string) => studioUsage.parse(await (await req(token, 'GET', '/api/galleries/usage')).json())
  return { ...t, A, B, req, create, ids, usage }
}

describe('GET /api/galleries/usage', () => {
  it('butuh login', async () => {
    const s = await setup()
    expect((await s.req(null, 'GET', '/api/galleries/usage')).status).toBe(401)
  })
  it('studio baru: paket Gratis, belum ada pemakaian, batas sesuai paket', async () => {
    const s = await setup()
    expect(await s.usage(s.A)).toEqual({ plan: 'free', planName: 'Gratis', limits: { maxGalleries: 3, maxPhotos: 300 }, used: { galleries: 0, photos: 0 }, folderLinkEnabled: true })
  })
  it('menghitung galeri dan semua foto milik studio itu saja', async () => {
    const s = await setup()
    await s.create(s.A, 5)
    await s.create(s.A, 7)
    await s.create(s.B, 4)
    expect((await s.usage(s.A)).used).toEqual({ galleries: 2, photos: 12 })
    expect((await s.usage(s.B)).used).toEqual({ galleries: 1, photos: 4 })
  })
  it('mengikuti paket studio', async () => {
    const s = await setup()
    s.galleryMem.setStudioPlan(STUDIO_A, 'unlimited')
    expect(await s.usage(s.A)).toMatchObject({ plan: 'unlimited', limits: { maxGalleries: null, maxPhotos: null } })
  })
})

describe('kuota saat membuat galeri', () => {
  it('Gratis: tiga galeri boleh, yang keempat ditolak 403 dengan kode dan pesan jelas, dan tidak ada yang dibuat', async () => {
    const s = await setup()
    for (let i = 0; i < 3; i++) expect((await s.create(s.A)).status).toBe(201)
    const photosBefore = s.galleryMem.photos.size
    const denied = await s.create(s.A)
    expect(denied.status).toBe(403)
    const body = (await denied.json()) as { error: string; code: string; limit: number; used: number }
    expect(body).toMatchObject({ code: 'quota_galleries', limit: 3, used: 3 })
    expect(body.error).toMatch(/Gratis/)
    expect(body.error).toMatch(/hubungi admin/i)
    expect((await s.usage(s.A)).used.galleries).toBe(3)
    expect(s.galleryMem.photos.size).toBe(photosBefore) // tidak ada foto yatim dari permintaan yang ditolak
  })

  it('Gratis: batas foto 300 di semua galeri; tepat di batas boleh, melebihi ditolak', async () => {
    const s = await setup()
    expect((await s.create(s.A, 200)).status).toBe(201)
    const over = await s.create(s.A, 101, { folderLink: folderLinkFor(s.ids(101, 'g')) })
    expect(over.status).toBe(403)
    expect(await over.json()).toMatchObject({ code: 'quota_photos', limit: 300, used: 200 })
    expect((await s.create(s.A, 100, { folderLink: folderLinkFor(s.ids(100, 'h')) })).status).toBe(201)
    expect((await s.usage(s.A)).used).toEqual({ galleries: 2, photos: 300 })
  })

  it('satu galeri yang sendirian melebihi batas foto juga ditolak', async () => {
    const s = await setup()
    const res = await s.create(s.A, 301)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'quota_photos', used: 0 })
  })

  it('id Drive ganda dihitung sekali (yang dihitung jumlah foto sungguhan)', async () => {
    const s = await setup()
    const res = await s.create(s.A, 0, { folderLink: folderLinkFor([...s.ids(200), ...s.ids(200)]) })
    expect(res.status).toBe(201)
    expect((await s.usage(s.A)).used.photos).toBe(200)
  })

  it('studio lain tidak ikut menghabiskan kuota', async () => {
    const s = await setup()
    for (let i = 0; i < 3; i++) await s.create(s.A)
    expect((await s.create(s.A)).status).toBe(403)
    expect((await s.create(s.B)).status).toBe(201)
  })

  it('menghapus galeri membebaskan kuota', async () => {
    const s = await setup()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) ids.push(galleryCreated.parse(await (await s.create(s.A)).json()).id)
    expect((await s.create(s.A)).status).toBe(403)
    expect((await s.req(s.A, 'DELETE', `/api/galleries/${ids[0]}`)).status).toBe(204)
    expect((await s.create(s.A)).status).toBe(201)
  })

  it('paket Pro dan Tanpa batas melonggarkan batas', async () => {
    const s = await setup()
    s.galleryMem.setStudioPlan(STUDIO_A, 'pro')
    for (let i = 0; i < 4; i++) expect((await s.create(s.A)).status).toBe(201)
    s.galleryMem.setStudioPlan(STUDIO_A, 'unlimited')
    expect((await s.create(s.A, 400, { folderLink: folderLinkFor(s.ids(400, 'u')) })).status).toBe(201)
  })

  it('menurunkan paket tidak menghapus galeri yang ada, hanya menahan yang baru', async () => {
    const s = await setup()
    s.galleryMem.setStudioPlan(STUDIO_A, 'pro')
    for (let i = 0; i < 5; i++) await s.create(s.A)
    s.galleryMem.setStudioPlan(STUDIO_A, 'free')
    expect((await s.req(s.A, 'GET', '/api/galleries')).status).toBe(200)
    expect((await s.usage(s.A)).used.galleries).toBe(5)
    expect((await s.create(s.A)).status).toBe(403)
  })

  it('dua pembuatan bersamaan di batas: tepat satu berhasil', async () => {
    const s = await setup()
    for (let i = 0; i < 2; i++) await s.create(s.A)
    const rs = await Promise.all([
      s.req(s.A, 'POST', '/api/galleries', { title: 'Balapan 1', folderLink: folderLinkFor(s.ids(1, 'x')) }),
      s.req(s.A, 'POST', '/api/galleries', { title: 'Balapan 2', folderLink: folderLinkFor(s.ids(1, 'y')) }),
    ])
    expect(rs.map((r) => r.status).sort()).toEqual([201, 403])
    await s.processor.idle()
    expect((await s.usage(s.A)).used.galleries).toBe(3)
  })

  it('kuota tidak menghalangi retry, hapus, dan penutupan akses di studio yang penuh', async () => {
    const s = await setup()
    const made = galleryCreated.parse(await (await s.create(s.A)).json())
    for (let i = 0; i < 2; i++) await s.create(s.A)
    expect((await s.create(s.A)).status).toBe(403)
    expect((await s.req(s.A, 'PATCH', `/api/galleries/${made.id}/access`, { closed: true })).status).toBe(200)
    expect((await s.req(s.A, 'GET', `/api/galleries/${made.id}`)).status).toBe(200)
  })
})
