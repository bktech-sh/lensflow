import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { authSession } from '@memora/shared'
import { generateInviteCode, hashInviteCode, inviteStatus, normalizeInviteCode } from './invites.js'
import { REFRESH_COOKIE } from './routes.js'
import { newStudioSlug, slugBase } from './slug.js'
import { cookieOf, makeTestApp, post } from './testing.js'

const PASSWORD = 'kata-sandi-baru-12345'
const body = (code: string, over: Record<string, unknown> = {}) => ({
  code,
  name: 'Budi',
  studioName: 'Studio Budi',
  email: 'budi@studio.test',
  password: PASSWORD,
  ...over,
})
const register = (app: ReturnType<typeof makeTestApp>['app'], b: unknown) => post(app, '/api/auth/register', b)

describe('kode undangan', () => {
  it('bentuk MEM-XXXX-XXXX-XXXX tanpa karakter yang mudah tertukar, dan acak', () => {
    const codes = new Set(Array.from({ length: 200 }, generateInviteCode))
    expect(codes.size).toBe(200)
    for (const c of codes) {
      expect(c).toMatch(/^MEM-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
      expect(c).not.toMatch(/[01OILU]/)
    }
  })

  it('normalisasi: huruf kecil, spasi, tanda hubung, dan awalan MEM opsional menghasilkan hash yang sama', () => {
    const c = generateInviteCode()
    const plain = c.replace(/^MEM-/, '').replace(/-/g, '')
    const variants = [c, c.toLowerCase(), ` ${c} `, plain, plain.toLowerCase(), c.replace(/-/g, ' ')]
    const hashes = new Set(variants.map((v) => hashInviteCode(normalizeInviteCode(v))))
    expect(hashes.size).toBe(1)
  })

  it('bentuk salah menghasilkan string kosong (tidak pernah cocok)', () => {
    for (const bad of ['', 'MEM-ABCD', 'MEM-ABCD-EFGH-IJKL-MNOP', 'MEM-0000-1111-OOOO', '!!!!!!!!!!!!']) expect(normalizeInviteCode(bad)).toBe('')
  })

  it('hash berkonteks: 64 hex dan berbeda dari SHA-256 polos (pemisahan domain), stabil untuk masukan sama', () => {
    const n = normalizeInviteCode(generateInviteCode())
    const h = hashInviteCode(n)
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(h).not.toBe(createHash('sha256').update(n).digest('hex'))
    expect(hashInviteCode(n)).toBe(h)
  })

  it('status: aktif, habis, kedaluwarsa, dicabut (dicabut paling kuat)', () => {
    const now = new Date('2026-12-22T00:00:00Z')
    const base = { usedCount: 0, maxUses: 1, expiresAt: null, revokedAt: null }
    expect(inviteStatus(base, now)).toBe('aktif')
    expect(inviteStatus({ ...base, usedCount: 1 }, now)).toBe('habis')
    expect(inviteStatus({ ...base, expiresAt: new Date('2026-12-21T00:00:00Z') }, now)).toBe('kedaluwarsa')
    expect(inviteStatus({ ...base, expiresAt: now }, now)).toBe('kedaluwarsa')
    expect(inviteStatus({ ...base, usedCount: 1, revokedAt: now }, now)).toBe('dicabut')
  })
})

describe('slug studio', () => {
  it('dasar slug: tanpa aksen dan simbol, selalu cocok aturan slug', () => {
    expect(slugBase('Studio Café Ñandú!')).toBe('studio-cafe-nandu')
    expect(slugBase('   ')).toBe('studio')
    expect(slugBase('🎉🎉')).toBe('studio')
    expect(slugBase('a'.repeat(100)).length).toBeLessThanOrEqual(40)
    for (const n of ['Lensa Senja', '---x---', 'A  B   C']) expect(newStudioSlug(n)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })
  it('akhiran acak membuat dua studio bernama sama tidak bentrok', () => {
    expect(newStudioSlug('Lensa Senja')).not.toBe(newStudioSlug('Lensa Senja'))
  })
})

describe('POST /api/auth/register', () => {
  it('berhasil: 201, sesi sesuai skema, cookie refresh, studio baru, kata sandi di-hash', async () => {
    const { app, mem } = makeTestApp()
    const code = mem.addInvite()
    const res = await register(app, body(code))
    expect(res.status).toBe(201)
    const session = authSession.parse(await res.json())
    expect(session.user).toMatchObject({ email: 'budi@studio.test', name: 'Budi', studioName: 'Studio Budi', hasPassword: true })
    expect(cookieOf(res, REFRESH_COOKIE)).toBeTruthy()
    expect(res.headers.get('cache-control')).toBe('no-store')
    const stored = [...mem.users.values()].find((u) => u.email === 'budi@studio.test')!
    expect(stored.passwordHash?.startsWith('$argon2id$')).toBe(true)
    expect(JSON.stringify(session)).not.toContain('argon2')
    // token yang diterbitkan langsung bisa dipakai
    const me = await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${session.accessToken}` } })
    expect(me.status).toBe(200)
  })

  it('setelah mendaftar, bisa masuk dengan email dan kata sandi itu', async () => {
    const { app, mem } = makeTestApp()
    await register(app, body(mem.addInvite()))
    const res = await post(app, '/api/auth/login', { email: 'budi@studio.test', password: PASSWORD })
    expect(res.status).toBe(200)
  })

  it('kode boleh diketik huruf kecil dan tanpa tanda hubung', async () => {
    const { app, mem } = makeTestApp()
    const code = mem.addInvite()
    const res = await register(app, body(code.toLowerCase().replace(/-/g, ' ')))
    expect(res.status).toBe(201)
  })

  it('kode sekali pakai tidak bisa dipakai dua kali', async () => {
    const { app, mem } = makeTestApp()
    const code = mem.addInvite()
    expect((await register(app, body(code))).status).toBe(201)
    const second = await register(app, body(code, { email: 'lain@studio.test' }))
    expect(second.status).toBe(403)
    expect([...mem.users.values()].some((u) => u.email === 'lain@studio.test')).toBe(false)
  })

  it('kode dengan jatah 3: tiga pendaftar lolos, keempat ditolak', async () => {
    const { app, mem } = makeTestApp()
    const code = mem.addInvite({ maxUses: 3 })
    for (let i = 1; i <= 3; i++) expect((await register(app, body(code, { email: `u${i}@studio.test` }))).status).toBe(201)
    expect((await register(app, body(code, { email: 'u4@studio.test' }))).status).toBe(403)
  })

  it('dua pendaftar bersamaan dengan kode sekali pakai: tepat satu berhasil', async () => {
    const { app, mem } = makeTestApp()
    const code = mem.addInvite()
    const rs = await Promise.all([register(app, body(code, { email: 'a@studio.test' })), register(app, body(code, { email: 'b@studio.test' }))])
    expect(rs.map((r) => r.status).sort()).toEqual([201, 403])
  })

  it('kode tidak ada, dicabut, dan kedaluwarsa menjawab sama persis (tidak membocorkan statusnya)', async () => {
    const { app, mem, clock } = makeTestApp()
    const revoked = mem.addInvite({ revokedAt: new Date(clock.t.getTime() - 1000) })
    const expired = mem.addInvite({ expiresAt: new Date(clock.t.getTime() - 1000) })
    const answers = await Promise.all(
      [generateInviteCode(), revoked, expired].map(async (c) => {
        const r = await register(app, body(c))
        return { status: r.status, json: await r.json() }
      })
    )
    expect(answers[0]!.status).toBe(403)
    expect(answers[1]).toEqual(answers[0])
    expect(answers[2]).toEqual(answers[0])
    expect(mem.users.size).toBe(0)
  })

  it('kode yang kedaluwarsa setelah dibuat ditolak saat jam maju', async () => {
    const { app, mem, clock, advance } = makeTestApp()
    const code = mem.addInvite({ expiresAt: new Date(clock.t.getTime() + 60_000) })
    advance(61_000)
    expect((await register(app, body(code))).status).toBe(403)
  })

  it('email sudah terdaftar: 409 dan jatah kode TIDAK berkurang', async () => {
    const { app, mem } = makeTestApp()
    await register(app, body(mem.addInvite()))
    const code = mem.addInvite()
    const dup = await register(app, body(code, { name: 'Budi Lain', studioName: 'Studio Lain' }))
    expect(dup.status).toBe(409)
    expect([...mem.invites.values()].map((i) => i.usedCount).sort()).toEqual([0, 1])
    // kode yang sama masih bisa dipakai dengan email lain
    expect((await register(app, body(code, { email: 'baru@studio.test' }))).status).toBe(201)
  })

  it('email dinormalkan huruf kecil sebelum dicek dan disimpan', async () => {
    const { app, mem } = makeTestApp()
    await register(app, body(mem.addInvite(), { email: '  BUDI@Studio.Test ' }))
    const dup = await register(app, body(mem.addInvite(), { email: 'budi@studio.test' }))
    expect(dup.status).toBe(409)
  })

  it('validasi: kata sandi pendek, email salah, nama kosong, body rusak -> 400 dan tidak memakai jatah', async () => {
    const { app, mem } = makeTestApp()
    const code = mem.addInvite()
    for (const over of [{ password: 'pendek' }, { email: 'bukan-email' }, { name: '   ' }, { studioName: '' }, { code: 'x' }]) {
      expect((await register(app, body(code, over))).status).toBe(400)
    }
    const raw = await app.request('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{rusak' })
    expect(raw.status).toBe(400)
    expect([...mem.invites.values()][0]!.usedCount).toBe(0)
  })

  it('dibatasi laju per IP: 10 percobaan lolos, ke-11 mendapat 429, dan pulih setelah jendela', async () => {
    const { app, advance } = makeTestApp()
    for (let i = 0; i < 10; i++) expect((await register(app, body(generateInviteCode()))).status).toBe(403)
    expect((await register(app, body(generateInviteCode()))).status).toBe(429)
    advance(16 * 60 * 1000)
    expect((await register(app, body(generateInviteCode()))).status).toBe(403)
  })

  it('kode palsu ditolak sebelum pekerjaan mahal: store tidak dipanggil untuk membuat akun dan kata sandi tidak di-hash', async () => {
    const { app, mem } = makeTestApp()
    const spy = vi.spyOn(mem.store, 'registerWithInvite')
    for (let i = 0; i < 3; i++) expect((await register(app, body(generateInviteCode()))).status).toBe(403)
    expect(spy).not.toHaveBeenCalled()
    // kode sah tetap sampai ke store
    expect((await register(app, body(mem.addInvite()))).status).toBe(201)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
