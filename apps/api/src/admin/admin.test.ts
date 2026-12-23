import { beforeAll, describe, expect, it } from 'vitest'
import { adminOverview, authSession } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import { makeTestApp, post } from '../auth/testing.js'
import type { UserRecord } from '../auth/store.js'
import { loadEnv } from '../env.js'
import type { AdminRows } from './summary.js'
import { summarize } from './summary.js'

const PASSWORD = 'kata-sandi-benar-123'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const account = (n: number, email: string): UserRecord => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, email, name: 'X', passwordHash: hash,
  googleSub: null, studioId: `00000000-0000-4000-8000-0000000000a${n}`, studioName: 'S',
})

const NOW = new Date('2026-12-22T12:00:00Z')
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000)
const rows: AdminRows = {
  studios: [
    { id: 's1', name: 'Lama', plan: 'free', createdAt: ago(40) },
    { id: 's2', name: 'Baru', plan: 'pro', createdAt: ago(0) },
  ],
  users: [
    { studioId: 's1', email: 'kedua@x.test', createdAt: ago(10) },
    { studioId: 's1', email: 'pemilik@x.test', createdAt: ago(40) },
  ],
  galleries: [
    { id: 'g1', studioId: 's1', status: 'ready', createdAt: ago(35), submittedAt: ago(3) },
    { id: 'g2', studioId: 's1', status: 'failed', createdAt: ago(35), submittedAt: null },
  ],
  photoCounts: [{ galleryId: 'g1', count: 100 }, { galleryId: 'g2', count: 5 }],
}
const source = { rows: async () => rows, storageSizes: async () => new Map([['galleries/g1', 1000], ['studios/s1', 50], ['galleries/yatim', 7]]) }

async function setup(email: string, emails = ['bos@memora.test']) {
  const logs: string[] = []
  const t = makeTestApp({ users: [account(1, email)], admin: { emails, source, quotaBytes: 5000, log: (l) => void logs.push(l) } })
  const token = authSession.parse(await (await post(t.app, '/api/auth/login', { email, password: PASSWORD })).json()).accessToken
  const get = (headers: Record<string, string> = { Authorization: `Bearer ${token}` }) => t.app.request('/api/admin/overview', { headers })
  return { get, logs }
}

describe('akses admin', () => {
  it('admin terdaftar mendapat ringkasan, tidak di-cache, dan tercatat di log', async () => {
    const s = await setup('bos@memora.test')
    const res = await s.get()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(adminOverview.parse(await res.json()).studios.total).toBe(2)
    expect(s.logs[0]).toContain('dibuka')
  })

  it('akun lain mendapat 404 tanpa data apa pun', async () => {
    const s = await setup('fotografer@x.test')
    const res = await s.get()
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'tidak ditemukan' })
    expect(s.logs[0]).toContain('ditolak')
  })

  it('tanpa login atau token palsu ditolak', async () => {
    const s = await setup('bos@memora.test')
    expect((await s.get({})).status).toBe(401)
    expect((await s.get({ Authorization: 'Bearer palsu' })).status).toBe(401)
  })

  it('tanpa ADMIN_EMAILS rutenya tidak ada sama sekali', async () => {
    const s = await setup('bos@memora.test', [])
    expect((await s.get()).status).toBe(404)
    expect((await s.get({})).status).toBe(404)
  })

  it('ADMIN_EMAILS dirapikan jadi huruf kecil; kosong berarti tidak ada admin', () => {
    const base = { DATABASE_URL: 'postgresql://x', JWT_SECRET: 'x'.repeat(32) }
    expect(loadEnv(base).ADMIN_EMAILS).toEqual([])
    expect(loadEnv({ ...base, ADMIN_EMAILS: ' Bos@Memora.test , ,b@x.test ' }).ADMIN_EMAILS).toEqual(['bos@memora.test', 'b@x.test'])
  })
})

describe('ringkasan', () => {
  it('menghitung pertumbuhan, corong, storage, dan calon upgrade', () => {
    const o = summarize(rows, new Map([['galleries/g1', 1000], ['studios/s1', 50], ['galleries/yatim', 7]]), 5000, NOW)
    expect(o.studios).toEqual({ total: 2, today: 1, last7: 1, last30: 1, active30: 1 })
    expect(o.funnel).toEqual({ registered: 2, createdGallery: 1, gotSelection: 1 })
    expect(o.galleries).toEqual({ total: 2, failed: 1, submitted: 1 })
    expect(o.photos).toBe(105)
    expect(o.storage).toEqual({ bytes: 1057, quotaBytes: 5000 })
    expect(o.list.map((s) => [s.name, s.email, s.bytes, s.nearLimit])).toEqual([['Baru', null, 0, false], ['Lama', 'pemilik@x.test', 1050, true]])
    expect(o.weekly).toHaveLength(8)
    expect(o.weekly.at(-1)!.count).toBe(1)
  })

  it('ukuran storage yang tidak terbaca menjadi null, bukan nol', () => {
    const o = summarize(rows, null, null, NOW)
    expect(o.storage.bytes).toBeNull()
    expect(o.list[0]!.bytes).toBeNull()
  })
})
