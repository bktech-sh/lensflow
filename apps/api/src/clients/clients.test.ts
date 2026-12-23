import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, galleryCreated, galleryDetail, normalizeWhatsapp, studioClient } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import type { UserRecord } from '../auth/store.js'
import { makeTestApp, post } from '../auth/testing.js'
import { API_KEY, fakeDrive, folderLinkFor, type FileSpec } from '../galleries/test-helpers.js'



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
  const t = makeTestApp({ driveApiKey: API_KEY, users: [user('a'), user('b')], driveFetch: drive.fetchFn })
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
    const res = await req(token, 'POST', '/api/galleries', { title: 'Wedding Cila', folderLink: folderLinkFor(['f1', 'f2']), ...over })
    return res
  }
  return { ...t, drive, A, B, req, create }
}

const CLIENT = { name: 'Cila', location: 'Depok', whatsapp: '0812 3456-7890' }

async function addClient(s: Awaited<ReturnType<typeof setup>>, token: string) {
  const res = await s.req(token, 'POST', '/api/clients', CLIENT)
  expect(res.status).toBe(201)
  return studioClient.parse(await res.json())
}
const list = async (s: Awaited<ReturnType<typeof setup>>, token: string) => studioClient.array().parse(await (await s.req(token, 'GET', '/api/clients')).json())
const detail = async (s: Awaited<ReturnType<typeof setup>>, token: string, id: string) => galleryDetail.parse(await (await s.req(token, 'GET', `/api/galleries/${id}`)).json())

describe('normalizeWhatsapp', () => {
  it('menyeragamkan ke kode negara', () => {
    expect(['0812 3456-7890', '+62 812 3456 7890', '812.3456.7890', '6281234567890'].map(normalizeWhatsapp)).toEqual(Array(4).fill('6281234567890'))
  })
  it('menolak yang bukan nomor', () => {
    expect(['', 'abc', '0812', '1'.repeat(16), '0812-abc-34567'].map(normalizeWhatsapp)).toEqual(Array(5).fill(null))
  })
})

describe('klien', () => {
  it('menolak tanpa token', async () => {
    const s = await setup()
    for (const [m, p] of [['GET', '/api/clients'], ['POST', '/api/clients'], ['PUT', '/api/clients/x'], ['DELETE', '/api/clients/x'], ['PATCH', '/api/galleries/x/client']] as const) {
      expect((await s.req(null, m, p, m === 'GET' ? undefined : {})).status, `${m} ${p}`).toBe(401)
    }
  })

  it('tambah, ubah, hapus, dan menolak nomor salah', async () => {
    const s = await setup()
    const c = await addClient(s, s.A)
    expect(c.whatsapp).toBe('6281234567890')
    expect((await s.req(s.A, 'POST', '/api/clients', { ...CLIENT, whatsapp: 'abc' })).status).toBe(400)
    expect((await s.req(s.A, 'PUT', `/api/clients/${c.id}`, { ...CLIENT, name: 'Cila B' })).status).toBe(204)
    expect((await list(s, s.A)).map((x) => x.name)).toEqual(['Cila B'])
    expect((await s.req(s.A, 'DELETE', `/api/clients/${c.id}`)).status).toBe(204)
    expect(await list(s, s.A)).toEqual([])
  })

  it('studio lain tidak bisa melihat, mengubah, menghapus, atau memakai klien', async () => {
    const s = await setup()
    const c = await addClient(s, s.A)
    expect(await list(s, s.B)).toEqual([])
    expect((await s.req(s.B, 'PUT', `/api/clients/${c.id}`, CLIENT)).status).toBe(404)
    expect((await s.req(s.B, 'DELETE', `/api/clients/${c.id}`)).status).toBe(404)
    expect((await s.create(s.B, { clientId: c.id })).status).toBe(404)
    const mine = galleryCreated.parse(await (await s.create(s.B)).json())
    await s.processor.idle()
    expect((await s.req(s.B, 'PATCH', `/api/galleries/${mine.id}/client`, { clientId: c.id })).status).toBe(404)
    expect((await s.req(s.A, 'PATCH', `/api/galleries/${mine.id}/client`, { clientId: c.id })).status).toBe(404)
  })

  it('menautkan ke galeri, tidak bocor ke halaman klien, dan hapus klien tidak menghapus galeri', async () => {
    const s = await setup()
    const c = await addClient(s, s.A)
    const g = galleryCreated.parse(await (await s.create(s.A, { clientId: c.id })).json())
    await s.processor.idle()
    expect((await detail(s, s.A, g.id)).client).toEqual({ id: c.id, name: 'Cila', whatsapp: '6281234567890' })
    expect((await list(s, s.A))[0]?.galleries).toBe(1)

    const publik = await (await s.req(null, 'GET', `/api/s/${g.clientToken}`)).text()
    expect(publik).not.toContain('6281234567890')
    expect(publik).not.toContain(c.id)

    expect((await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/client`, { clientId: null })).status).toBe(204)
    expect((await detail(s, s.A, g.id)).client).toBeNull()
    await s.req(s.A, 'PATCH', `/api/galleries/${g.id}/client`, { clientId: c.id })
    await s.req(s.A, 'DELETE', `/api/clients/${c.id}`)
    expect((await detail(s, s.A, g.id)).client).toBeNull()
  })
})
