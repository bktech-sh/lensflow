import { generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { authSession } from '@memora/shared'
import { createGoogleVerifier } from './google.js'
import { hashPassword } from './password.js'
import { REFRESH_COOKIE } from './routes.js'
import { defaultStudioName, newStudioSlug } from './slug.js'
import type { UserRecord } from './store.js'
import { cookieOf, makeTestApp, post } from './testing.js'

const CLIENT_ID = 'klien-uji.apps.googleusercontent.com'
let hash: string
beforeAll(async () => {
  hash = await hashPassword('kata-sandi-benar-123')
})

/** Pembuat token Google palsu dengan kunci uji. Mengembalikan verifier yang memercayai kunci itu. */
async function fakeGoogle() {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const verifier = (clock: { t: Date }) => createGoogleVerifier(CLIENT_ID, publicKey, () => clock.t)
  /** Token bertanda waktu dari jam uji (bukan jam nyata): exp = jam uji + expInSeconds. */
  const token = async (claims: Record<string, unknown>, nonce: string, clock: { t: Date }, expInSeconds = 600) => {
    const nowSec = Math.floor(clock.t.getTime() / 1000)
    return new SignJWT({ nonce, email_verified: true, ...claims })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer('https://accounts.google.com')
      .setAudience(CLIENT_ID)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + expInSeconds)
      .sign(privateKey)
  }
  return { verifier, token }
}

const NONCE = 'nonce-uji-yang-cukup-panjang-123'
const signup = (app: ReturnType<typeof makeTestApp>['app'], credential: string, over: Record<string, unknown> = {}) =>
  post(app, '/api/auth/google/signup', { credential, nonce: NONCE, acceptTerms: true, ...over })

async function setup(opts: { openSignup?: boolean; users?: UserRecord[] } = {}) {
  const g = await fakeGoogle()
  const t = makeTestApp({ users: opts.users ?? [], openSignup: opts.openSignup, googleFactory: g.verifier })
  const tok = (sub: string, email: string, name?: string) => g.token({ sub, email, ...(name ? { name } : {}) }, NONCE, t.clock)
  return { ...t, tok, g }
}

const existing = (over: Partial<UserRecord> = {}): UserRecord => ({
  id: '11111111-1111-4111-8111-111111111111',
  email: 'lama@studio.test',
  name: 'Lama',
  passwordHash: hash,
  googleSub: null,
  studioId: '22222222-2222-4222-8222-222222222222',
  studioName: 'Studio Lama',
  ...over,
})

describe('GET /api/auth/options', () => {
  it('melaporkan apakah daftar terbuka dibuka, bawaan tertutup, tanpa login', async () => {
    const closed = makeTestApp()
    expect(await (await closed.app.request('/api/auth/options')).json()).toMatchObject({ openSignup: false })
    const open = makeTestApp({ openSignup: true })
    expect(await (await open.app.request('/api/auth/options')).json()).toMatchObject({ openSignup: true })
  })
})

describe('POST /api/auth/google/signup', () => {
  it('saklar mati: 403 dengan kode signup_closed, dan tidak ada akun dibuat', async () => {
    const s = await setup({ openSignup: false })
    const res = await signup(s.app, await s.tok('sub-1', 'baru@gmail.test', 'Budi Santoso'))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'signup_closed' })
    expect(s.mem.users.size).toBe(0)
  })

  it('saklar menyala: 201, akun dan studio baru, paket tanpa kata sandi, terkunci ke Google, persetujuan tercatat', async () => {
    const s = await setup({ openSignup: true })
    const res = await signup(s.app, await s.tok('sub-1', 'Baru@Gmail.test', 'Budi Santoso'))
    expect(res.status).toBe(201)
    const session = authSession.parse(await res.json())
    expect(session.user).toMatchObject({ email: 'baru@gmail.test', name: 'Budi Santoso', studioName: 'Studio Budi', hasPassword: false })
    expect(cookieOf(res, REFRESH_COOKIE)).toBeTruthy()
    const u = [...s.mem.users.values()][0]!
    expect(u).toMatchObject({ passwordHash: null, googleSub: 'sub-1' })
    expect(s.mem.termsAccepted.get(u.id)).toEqual(s.clock.t)
    // token yang diterbitkan langsung dipakai
    expect((await s.app.request('/api/auth/me', { headers: { Authorization: `Bearer ${session.accessToken}` } })).status).toBe(200)
  })

  it('tanpa persetujuan ketentuan (false, hilang, atau bukan boolean true): 400 dan tidak ada akun', async () => {
    const s = await setup({ openSignup: true })
    const cred = await s.tok('sub-1', 'baru@gmail.test')
    for (const over of [{ acceptTerms: false }, { acceptTerms: 'true' }, { acceptTerms: 1 }, { acceptTerms: undefined }]) {
      expect((await signup(s.app, cred, over)).status).toBe(400)
    }
    expect(s.mem.users.size).toBe(0)
  })

  it('token palsu, kedaluwarsa, nonce salah, atau email belum terverifikasi: 401 dan tidak ada akun', async () => {
    const s = await setup({ openSignup: true })
    const bad = [
      'bukan-jwt-sama-sekali-dan-cukup-panjang',
      await s.g.token({ sub: 's', email: 'a@b.test' }, NONCE, s.clock, -60),
      await s.g.token({ sub: 's', email: 'a@b.test' }, 'nonce-lain-yang-cukup-panjang-99', s.clock),
      await s.g.token({ sub: 's', email: 'a@b.test', email_verified: false }, NONCE, s.clock),
    ]
    for (const c of bad) expect((await signup(s.app, c)).status).toBe(401)
    expect(s.mem.users.size).toBe(0)
  })

  it('akun sudah ada dengan identitas Google yang sama: masuk (200), tidak membuat akun kedua', async () => {
    const s = await setup({ openSignup: true, users: [existing({ googleSub: 'sub-9', email: 'g@studio.test' })] })
    const res = await signup(s.app, await s.tok('sub-9', 'g@studio.test'))
    expect(res.status).toBe(200)
    expect(authSession.parse(await res.json()).user.studioName).toBe('Studio Lama')
    expect(s.mem.users.size).toBe(1)
  })

  it('email sudah punya akun tanpa Google: masuk ke akun itu dan mengunci Google-nya (email Google terverifikasi)', async () => {
    const s = await setup({ openSignup: true, users: [existing()] })
    const res = await signup(s.app, await s.tok('sub-baru', 'lama@studio.test'))
    expect(res.status).toBe(200)
    expect([...s.mem.users.values()][0]!.googleSub).toBe('sub-baru')
    expect(s.mem.users.size).toBe(1)
  })

  it('email sudah terkunci ke identitas Google LAIN: 409 dan akun lama tidak berubah', async () => {
    const s = await setup({ openSignup: true, users: [existing({ googleSub: 'sub-asli' })] })
    const res = await signup(s.app, await s.tok('sub-penyerang', 'lama@studio.test'))
    expect(res.status).toBe(409)
    expect([...s.mem.users.values()][0]!.googleSub).toBe('sub-asli')
    expect(s.mem.users.size).toBe(1)
  })

  it('dua pendaftaran bersamaan untuk identitas yang sama: satu akun saja, keduanya berhasil masuk', async () => {
    const s = await setup({ openSignup: true })
    const cred = await s.tok('sub-r', 'balap@gmail.test', 'Rani')
    const rs = await Promise.all([signup(s.app, cred), signup(s.app, cred)])
    expect(rs.map((r) => r.status).sort()).toEqual([200, 201])
    expect(s.mem.users.size).toBe(1)
  })

  it('kalah balapan membuat akun: masuk ke akun milik pemenang (200), bukan galat', async () => {
    const s = await setup({ openSignup: true })
    // Simulasi: permintaan lain menang menyisipkan akun yang sama tepat sebelum penyisipan kita, jadi store menjawab 'taken'.
    const winner = existing({ id: '55555555-5555-4555-8555-555555555555', email: 'balap@gmail.test', googleSub: 'sub-balap', passwordHash: null, studioName: 'Studio Pemenang' })
    vi.spyOn(s.mem.store, 'registerWithGoogle').mockImplementationOnce(async () => {
      s.mem.users.set(winner.id, winner)
      return { ok: false, reason: 'taken' }
    })
    const res = await signup(s.app, await s.tok('sub-balap', 'balap@gmail.test', 'Pemenang'))
    expect(res.status).toBe(200)
    expect(authSession.parse(await res.json()).user.studioName).toBe('Studio Pemenang')
    expect(s.mem.users.size).toBe(1)
  })

  it('dua identitas Google berbeda berebut menautkan satu akun lama: hanya satu yang masuk, yang lain 409', async () => {
    const s = await setup({ openSignup: true, users: [existing()] })
    const [a, b] = await Promise.all([s.tok('sub-a', 'lama@studio.test'), s.tok('sub-b', 'lama@studio.test')])
    const rs = await Promise.all([signup(s.app, a), signup(s.app, b)])
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409])
    expect(['sub-a', 'sub-b']).toContain([...s.mem.users.values()][0]!.googleSub)
  })

  it('penautan Google kalah balapan (linkGoogleSub menjawab false): 409 dan akun tidak dimasuki', async () => {
    const s = await setup({ openSignup: true, users: [existing()] })
    vi.spyOn(s.mem.store, 'linkGoogleSub').mockResolvedValueOnce(false)
    const res = await signup(s.app, await s.tok('sub-kalah', 'lama@studio.test'))
    expect(res.status).toBe(409)
    expect(res.headers.getSetCookie().some((l) => l.startsWith(`${REFRESH_COOKIE}=`))).toBe(false)
    expect([...s.mem.users.values()][0]!.googleSub).toBeNull()
  })

  it('dibatasi laju per IP: 10 percobaan lolos, ke-11 mendapat 429', async () => {
    const s = await setup({ openSignup: true })
    for (let i = 0; i < 10; i++) expect((await signup(s.app, 'bukan-jwt-sama-sekali-dan-cukup-panjang')).status).toBe(401)
    expect((await signup(s.app, 'bukan-jwt-sama-sekali-dan-cukup-panjang')).status).toBe(429)
  })

  it('Google tidak dikonfigurasi: 503', async () => {
    const t = makeTestApp({ openSignup: true, google: null })
    expect((await signup(t.app, 'x'.repeat(30))).status).toBe(503)
  })
})

describe('login Google tetap hanya untuk akun yang sudah ada', () => {
  it('walau daftar terbuka dinyalakan, /google untuk identitas baru tetap 403', async () => {
    const s = await setup({ openSignup: true })
    const res = await post(s.app, '/api/auth/google', { credential: await s.tok('sub-z', 'asing@gmail.test'), nonce: NONCE })
    expect(res.status).toBe(403)
    expect(s.mem.users.size).toBe(0)
  })
})

describe('nama dan slug awal', () => {
  it('nama studio dari nama depan Google, atau dari email bila tidak ada nama', () => {
    expect(defaultStudioName('Budi Santoso', 'x@y.test')).toBe('Studio Budi')
    expect(defaultStudioName('  ', 'rani.putri99@gmail.test')).toBe('Studio rani putri99')
    expect(defaultStudioName(null, '@')).toBe('Studio Baru')
    expect(defaultStudioName('A'.repeat(300), 'x@y.test').length).toBeLessThanOrEqual(100)
  })
  it('slug tetap valid untuk nama non-Latin', () => {
    expect(newStudioSlug(defaultStudioName('日本語', 'x@y.test'))).toMatch(/^studio-[a-z0-9]{6}$|^[a-z0-9]+(-[a-z0-9]+)*$/)
  })
})
