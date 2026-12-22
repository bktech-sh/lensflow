import { generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'
import { authSession } from '@lensaflow/shared'
import { createGoogleVerifier } from './google.js'
import { hashPassword } from './password.js'
import { REFRESH_COOKIE } from './routes.js'
import type { UserRecord } from './store.js'
import { ACCESS_TTL_SECONDS, secretKey, signAccessToken } from './tokens.js'
import { cookieOf, makeTestApp, ORIGIN, post } from './testing.js'

const PASSWORD = 'kata-sandi-benar-123'
let hash: string

const baseUser = (over: Partial<UserRecord> = {}): UserRecord => ({
  id: '11111111-1111-4111-8111-111111111111',
  email: 'ari@studio.test',
  name: 'Ari',
  passwordHash: hash,
  googleSub: null,
  studioId: '22222222-2222-4222-8222-222222222222',
  studioName: 'Studio Uji',
  ...over,
})

beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const login = (app: ReturnType<typeof makeTestApp>['app'], email = 'ari@studio.test', password = PASSWORD) =>
  post(app, '/api/auth/login', { email, password })

describe('password', () => {
  it('hash memakai Argon2id dan bukan teks asli', () => {
    expect(hash.startsWith('$argon2id$')).toBe(true)
    expect(hash).not.toContain(PASSWORD)
  })
})

describe('POST /api/auth/login', () => {
  it('berhasil: sesi sesuai skema bersama, cookie refresh httpOnly di path auth', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const res = await login(app)
    expect(res.status).toBe(200)
    const session = authSession.parse(await res.json())
    expect(session.user).toEqual({ id: baseUser().id, email: 'ari@studio.test', name: 'Ari', studioId: baseUser().studioId, studioName: 'Studio Uji', hasPassword: true })
    const line = res.headers.getSetCookie().find((l) => l.startsWith(`${REFRESH_COOKIE}=`))!
    expect(line).toMatch(/HttpOnly/i)
    expect(line).toMatch(/SameSite=Lax/i)
    expect(line).toMatch(/Path=\/api\/auth/)
    expect(res.headers.get('cache-control')).toBe('no-store')
    // kata sandi / hash tidak pernah ikut di respons
    expect(JSON.stringify(session)).not.toContain('argon2')
  })

  it('email dinormalkan (huruf besar dan spasi)', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    expect((await login(app, '  ARI@Studio.Test ')).status).toBe(200)
  })

  it('kata sandi salah dan email tidak dikenal menjawab sama persis (tidak membocorkan akun)', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const wrong = await login(app, 'ari@studio.test', 'salah-salah-salah')
    const unknown = await login(app, 'tidak-ada@studio.test')
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await wrong.json()).toEqual(await unknown.json())
  })

  it('akun tanpa kata sandi (khusus Google) tidak bisa masuk dengan kata sandi apa pun', async () => {
    const { app } = makeTestApp({ users: [baseUser({ passwordHash: null })] })
    expect((await login(app, 'ari@studio.test', '')).status).toBe(400)
    expect((await login(app, 'ari@studio.test', 'apa-saja')).status).toBe(401)
  })

  it('menolak body rusak atau tidak lengkap dengan 400', async () => {
    const { app } = makeTestApp()
    expect((await post(app, '/api/auth/login', { email: 'x' })).status).toBe(400)
    const raw = await app.request('/api/auth/login', { method: 'POST', body: '{bukan json', headers: { 'Content-Type': 'application/json' } })
    expect(raw.status).toBe(400)
  })

  it('menolak body terlalu besar', async () => {
    const { app } = makeTestApp()
    const res = await post(app, '/api/auth/login', { email: 'a@b.co', password: 'x'.repeat(20_000) })
    expect(res.status).toBe(413)
  })

  it('membatasi percobaan per email: percobaan ke-9 mendapat 429, lalu pulih setelah jendela lewat', async () => {
    const { app, advance } = makeTestApp({ users: [baseUser()] })
    for (let i = 0; i < 8; i++) expect((await login(app, 'ari@studio.test', 'salah-salah-salah')).status).toBe(401)
    expect((await login(app, 'ari@studio.test', PASSWORD)).status).toBe(429)
    advance(16 * 60 * 1000)
    expect((await login(app, 'ari@studio.test', PASSWORD)).status).toBe(200)
  })
})

describe('GET /api/auth/me dan penjaga rute', () => {
  const get = (app: ReturnType<typeof makeTestApp>['app'], token?: string) =>
    app.request('/api/auth/me', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  const token = async (app: ReturnType<typeof makeTestApp>['app']) =>
    authSession.parse(await (await login(app)).json()).accessToken

  it('token sah mendapat data pengguna', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const res = await get(app, await token(app))
    expect(res.status).toBe(200)
    expect(((await res.json()) as { user: { email: string } }).user.email).toBe('ari@studio.test')
  })

  it('tanpa token, token acak, atau skema salah mendapat 401', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    expect((await get(app)).status).toBe(401)
    expect((await get(app, 'bukan.jwt.sama-sekali')).status).toBe(401)
    const t = await token(app)
    expect((await app.request('/api/auth/me', { headers: { Authorization: `Basic ${t}` } })).status).toBe(401)
  })

  it('token kedaluwarsa ditolak', async () => {
    const { app, advance } = makeTestApp({ users: [baseUser()] })
    const t = await token(app)
    advance((ACCESS_TTL_SECONDS + 5) * 1000)
    expect((await get(app, t)).status).toBe(401)
  })

  it('token yang ditandatangani rahasia lain ditolak', async () => {
    const { app, clock } = makeTestApp({ users: [baseUser()] })
    const forged = await signAccessToken(secretKey('rahasia-lain-yang-juga-panjang-0123456789'), { userId: baseUser().id, studioId: baseUser().studioId }, clock.t)
    expect((await get(app, forged)).status).toBe(401)
  })

  it('token tanpa tanda tangan (alg none) ditolak', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: baseUser().id, sid: baseUser().studioId, iss: 'lensaflow', aud: 'lensaflow-api', exp: 9999999999 })}.`
    expect((await get(app, none)).status).toBe(401)
  })

  it('akun yang dihapus kehilangan akses seketika walau token masih berlaku', async () => {
    const { app, mem } = makeTestApp({ users: [baseUser()] })
    const t = await token(app)
    mem.deleteUser(baseUser().id)
    expect((await get(app, t)).status).toBe(401)
  })
})

describe('POST /api/auth/refresh', () => {
  const refresh = (app: ReturnType<typeof makeTestApp>['app'], cookie?: string | null, headers: Record<string, string> = {}) =>
    post(app, '/api/auth/refresh', undefined, { ...(cookie ? { Cookie: `${REFRESH_COOKIE}=${cookie}` } : {}), ...headers })

  it('memutar token: cookie baru berbeda dan sesi valid', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const first = cookieOf(await login(app), REFRESH_COOKIE)!
    const res = await refresh(app, first, { Origin: ORIGIN })
    expect(res.status).toBe(200)
    authSession.parse(await res.json())
    const second = cookieOf(res, REFRESH_COOKIE)!
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
  })

  it('tanpa cookie mendapat 401', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    expect((await refresh(app)).status).toBe(401)
  })

  it('cookie asal-asalan mendapat 401 dan cookie dibersihkan', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const res = await refresh(app, 'token-ngawur')
    expect(res.status).toBe(401)
    expect(res.headers.getSetCookie().join(';')).toMatch(new RegExp(`${REFRESH_COOKIE}=;`))
  })

  it('menolak Origin yang bukan milik web kita (lapisan CSRF)', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const c = cookieOf(await login(app), REFRESH_COOKIE)!
    expect((await refresh(app, c, { Origin: 'https://jahat.example' })).status).toBe(403)
  })

  it('token lama dipakai ulang di luar jendela balapan: seluruh keluarga dicabut', async () => {
    const { app, advance } = makeTestApp({ users: [baseUser()] })
    const first = cookieOf(await login(app), REFRESH_COOKIE)!
    const second = cookieOf(await refresh(app, first), REFRESH_COOKIE)!
    advance(60_000)
    const replay = await refresh(app, first)
    expect(replay.status).toBe(401)
    // token pengganti yang sah ikut mati
    expect((await refresh(app, second)).status).toBe(401)
  })

  it('token lama dipakai ulang sesaat (dua tab): ditolak tanpa mencabut dan tanpa menyentuh cookie', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const first = cookieOf(await login(app), REFRESH_COOKIE)!
    const second = cookieOf(await refresh(app, first), REFRESH_COOKIE)!
    const race = await refresh(app, first)
    expect(race.status).toBe(401)
    expect(race.headers.getSetCookie()).toEqual([])
    expect((await refresh(app, second)).status).toBe(200)
  })

  it('token kedaluwarsa ditolak', async () => {
    const { app, advance } = makeTestApp({ users: [baseUser()] })
    const c = cookieOf(await login(app), REFRESH_COOKIE)!
    advance(31 * 24 * 60 * 60 * 1000)
    expect((await refresh(app, c)).status).toBe(401)
  })

  it('akun dihapus: refresh gagal', async () => {
    const { app, mem } = makeTestApp({ users: [baseUser()] })
    const c = cookieOf(await login(app), REFRESH_COOKIE)!
    mem.deleteUser(baseUser().id)
    expect((await refresh(app, c)).status).toBe(401)
  })
})

describe('POST /api/auth/logout', () => {
  it('mencabut sesi: refresh sesudahnya gagal, cookie dibersihkan, jawaban 204', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const c = cookieOf(await login(app), REFRESH_COOKIE)!
    const out = await post(app, '/api/auth/logout', undefined, { Cookie: `${REFRESH_COOKIE}=${c}`, Origin: ORIGIN })
    expect(out.status).toBe(204)
    expect(out.headers.getSetCookie().join(';')).toMatch(new RegExp(`${REFRESH_COOKIE}=;`))
    expect((await post(app, '/api/auth/refresh', undefined, { Cookie: `${REFRESH_COOKIE}=${c}` })).status).toBe(401)
  })

  it('menolak Origin asing', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    expect((await post(app, '/api/auth/logout', undefined, { Origin: 'https://jahat.example' })).status).toBe(403)
  })
})

describe('POST /api/auth/google', () => {
  const CLIENT_ID = 'klien-uji.apps.googleusercontent.com'
  const NONCE = 'n'.repeat(22)
  let keys: Awaited<ReturnType<typeof generateKeyPair>>
  beforeAll(async () => {
    keys = await generateKeyPair('RS256')
  })

  const idToken = (clock: { t: Date }, over: Record<string, unknown> = {}, opts: { aud?: string; iss?: string; expIn?: number } = {}) => {
    const iat = Math.floor(clock.t.getTime() / 1000)
    return new SignJWT({ email: 'ari@studio.test', email_verified: true, nonce: NONCE, ...over })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject('google-sub-1')
      .setIssuer(opts.iss ?? 'https://accounts.google.com')
      .setAudience(opts.aud ?? CLIENT_ID)
      .setIssuedAt(iat)
      .setExpirationTime(iat + (opts.expIn ?? 3600))
      .sign(keys.privateKey)
  }
  const setup = (users: UserRecord[] = [baseUser()]) => {
    // verifier memakai jam yang sama dengan app
    return makeTestApp({ users, googleFactory: (clock) => createGoogleVerifier(CLIENT_ID, keys.publicKey, () => clock.t) })
  }
  const call = (app: ReturnType<typeof makeTestApp>['app'], credential: string, nonce = NONCE) =>
    post(app, '/api/auth/google', { credential, nonce })

  it('akun terdaftar: masuk dan identitas Google terkunci ke akun itu', async () => {
    const s = setup()
    const res = await call(s.app, await idToken(s.clock))
    expect(res.status).toBe(200)
    authSession.parse(await res.json())
    expect(cookieOf(res, REFRESH_COOKIE)).toBeTruthy()
    expect(s.mem.users.get(baseUser().id)?.googleSub).toBe('google-sub-1')
    // login kedua lewat sub, tidak butuh email cocok
    expect((await call(s.app, await idToken(s.clock, { email: 'ganti@lain.test' }))).status).toBe(200)
  })

  it('email belum terdaftar: 403 dan tidak ada akun dibuat', async () => {
    const s = setup()
    const res = await call(s.app, await idToken(s.clock, { email: 'orang-asing@gmail.test' }))
    expect(res.status).toBe(403)
    expect(s.mem.users.size).toBe(1)
  })

  it('akun yang sudah terkunci ke Google lain tidak bisa diambil alih lewat email yang sama', async () => {
    const s = setup([baseUser({ googleSub: 'google-sub-asli' })])
    expect((await call(s.app, await idToken(s.clock))).status).toBe(403)
  })

  it.each([
    ['audience salah', { aud: 'klien-lain.apps.googleusercontent.com' }, {}, NONCE],
    ['issuer salah', { iss: 'https://jahat.example' }, {}, NONCE],
    ['kedaluwarsa', { expIn: -10 }, {}, NONCE],
    ['email belum terverifikasi', {}, { email_verified: false }, NONCE],
    ['nonce tidak cocok', {}, {}, 'x'.repeat(22)],
  ] as const)('menolak ID token: %s', async (_n, opts, claims, nonce) => {
    const s = setup()
    const res = await call(s.app, await idToken(s.clock, { ...claims }, { ...opts }), nonce)
    expect(res.status).toBe(401)
  })

  it('menolak token yang ditandatangani kunci lain', async () => {
    const s = setup()
    const other = await generateKeyPair('RS256')
    const iat = Math.floor(s.clock.t.getTime() / 1000)
    const forged = await new SignJWT({ email: 'ari@studio.test', email_verified: true, nonce: NONCE })
      .setProtectedHeader({ alg: 'RS256' }).setSubject('x').setIssuer('https://accounts.google.com').setAudience(CLIENT_ID)
      .setIssuedAt(iat).setExpirationTime(iat + 3600).sign(other.privateKey)
    expect((await call(s.app, forged)).status).toBe(401)
  })

  it('login Google dimatikan bila Client ID tidak dikonfigurasi', async () => {
    const { app } = makeTestApp({ users: [baseUser()], google: null })
    expect((await post(app, '/api/auth/google', { credential: 'x'.repeat(30), nonce: NONCE })).status).toBe(503)
  })

  it('body tidak valid mendapat 400', async () => {
    const s = setup()
    expect((await post(s.app, '/api/auth/google', { credential: 'pendek' })).status).toBe(400)
  })
})

describe('pengaturan akun: PATCH /api/auth/me dan POST /api/auth/password', () => {
  const OTHER_STUDIO = '33333333-3333-4333-8333-333333333333'
  const other = () => baseUser({ id: '44444444-4444-4444-8444-444444444444', email: 'bima@lain.test', name: 'Bima', studioId: OTHER_STUDIO, studioName: 'Studio Lain' })
  const NEW_PASSWORD = 'kata-sandi-baru-yang-panjang-9'
  type App = ReturnType<typeof makeTestApp>['app']
  const session = async (app: App, email = 'ari@studio.test') => {
    const res = await login(app, email)
    return { token: authSession.parse(await res.json()).accessToken, cookie: cookieOf(res, REFRESH_COOKIE)! }
  }
  const send = (app: App, method: 'PATCH' | 'POST', path: string, token: string | null, body: unknown) =>
    app.request(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  const patchMe = (app: App, token: string | null, body: unknown) => send(app, 'PATCH', '/api/auth/me', token, body)
  const changePw = (app: App, token: string | null, body: unknown) => send(app, 'POST', '/api/auth/password', token, body)
  const refresh = (app: App, cookie: string) => app.request('/api/auth/refresh', { method: 'POST', headers: { Cookie: `${REFRESH_COOKIE}=${cookie}` } })

  it('mengubah nama dan nama studio; hasilnya terlihat di /me dan di login berikutnya', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const { token } = await session(app)
    const res = await patchMe(app, token, { name: '  Ari Baru  ', studioName: ' Studio Baru ' })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { user: { name: string; studioName: string } }).user).toMatchObject({ name: 'Ari Baru', studioName: 'Studio Baru' })
    const me = (await (await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })).json()) as { user: { name: string; studioName: string } }
    expect(me.user).toMatchObject({ name: 'Ari Baru', studioName: 'Studio Baru' })
    expect(authSession.parse(await (await login(app)).json()).user.studioName).toBe('Studio Baru')
  })

  it('hanya mengubah studio milik sendiri: studio lain tidak tersentuh, dan studioId di body diabaikan', async () => {
    const { app, mem } = makeTestApp({ users: [baseUser(), other()] })
    const { token } = await session(app)
    const res = await patchMe(app, token, { name: 'Ari', studioName: 'Dibajak', studioId: OTHER_STUDIO, id: other().id })
    expect(res.status).toBe(200)
    expect(mem.users.get(other().id)).toMatchObject({ name: 'Bima', studioName: 'Studio Lain', studioId: OTHER_STUDIO })
    expect(mem.users.get(baseUser().id)).toMatchObject({ studioName: 'Dibajak', studioId: baseUser().studioId })
  })

  it.each([
    ['nama kosong', { name: '   ', studioName: 'S' }],
    ['studio kosong', { name: 'A', studioName: '' }],
    ['nama terlalu panjang', { name: 'a'.repeat(101), studioName: 'S' }],
    ['tipe salah', { name: 5, studioName: 'S' }],
    ['kurang field', { name: 'A' }],
  ])('profil ditolak 400: %s', async (_n, body) => {
    const { app, mem } = makeTestApp({ users: [baseUser()] })
    const { token } = await session(app)
    expect((await patchMe(app, token, body)).status).toBe(400)
    expect(mem.users.get(baseUser().id)).toMatchObject({ name: 'Ari', studioName: 'Studio Uji' })
  })

  it.each([
    ['PATCH', '/api/auth/me', { name: 'A', studioName: 'S' }],
    ['POST', '/api/auth/password', { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }],
  ] as const)('%s %s tanpa token mendapat 401', async (method, path, body) => {
    const { app } = makeTestApp({ users: [baseUser()] })
    expect((await send(app, method, path, null, body)).status).toBe(401)
    expect((await send(app, method, path, 'bukan.jwt.sama-sekali', body)).status).toBe(401)
  })

  it('ganti kata sandi: yang lama tidak berlaku, yang baru berlaku, dan hash baru Argon2id', async () => {
    const { app, mem } = makeTestApp({ users: [baseUser()] })
    const { token } = await session(app)
    const res = await changePw(app, token, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
    expect(res.status).toBe(200)
    expect(authSession.parse(await res.json()).user.hasPassword).toBe(true)
    expect(mem.users.get(baseUser().id)!.passwordHash).toMatch(/^\$argon2id\$/)
    expect(mem.users.get(baseUser().id)!.passwordHash).not.toContain(NEW_PASSWORD)
    expect((await login(app, 'ari@studio.test', PASSWORD)).status).toBe(401)
    expect((await login(app, 'ari@studio.test', NEW_PASSWORD)).status).toBe(200)
  })

  it('semua sesi lama dicabut (refresh gagal), perangkat yang mengganti mendapat sesi baru yang bisa di-refresh', async () => {
    const { app } = makeTestApp({ users: [baseUser()] })
    const a = await session(app) // perangkat yang mengganti
    const b = await session(app) // perangkat lain
    const res = await changePw(app, a.token, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
    const fresh = cookieOf(res, REFRESH_COOKIE)!
    expect(fresh).toBeTruthy()
    expect(fresh).not.toBe(a.cookie)
    expect((await refresh(app, a.cookie)).status).toBe(401)
    expect((await refresh(app, b.cookie)).status).toBe(401)
    expect((await refresh(app, fresh)).status).toBe(200)
  })

  it('kata sandi saat ini salah: 403 (bukan 401), tidak ada yang berubah', async () => {
    const { app, mem } = makeTestApp({ users: [baseUser()] })
    const { token, cookie } = await session(app)
    const before = mem.users.get(baseUser().id)!.passwordHash
    const res = await changePw(app, token, { currentPassword: 'salah-sekali-ini', newPassword: NEW_PASSWORD })
    expect(res.status).toBe(403)
    expect(await res.text()).not.toContain('argon2')
    expect(mem.users.get(baseUser().id)!.passwordHash).toBe(before)
    expect((await refresh(app, cookie)).status).toBe(200) // sesi tidak dicabut
  })

  it.each([
    ['terlalu pendek', 'pendek-123'],
    ['terlalu panjang', 'a'.repeat(201)],
    ['sama dengan yang lama', PASSWORD],
  ])('kata sandi baru ditolak 400: %s', async (_n, newPassword) => {
    const { app, mem } = makeTestApp({ users: [baseUser()] })
    const { token } = await session(app)
    const before = mem.users.get(baseUser().id)!.passwordHash
    expect((await changePw(app, token, { currentPassword: PASSWORD, newPassword })).status).toBe(400)
    expect(mem.users.get(baseUser().id)!.passwordHash).toBe(before)
  })

  it('akun khusus Google tidak bisa mengganti kata sandi (409) dan tidak mendapat kata sandi lewat jalur ini', async () => {
    const googleOnly = baseUser({ passwordHash: null, googleSub: 'g-1' })
    const { app, mem } = makeTestApp({ users: [googleOnly] })
    const t = await signAccessToken(secretKey('rahasia-uji-yang-panjang-sekali-0123456789'), { userId: googleOnly.id, studioId: googleOnly.studioId }, new Date('2026-12-22T00:00:00Z'))
    const res = await changePw(app, t, { currentPassword: 'apa-saja', newPassword: NEW_PASSWORD })
    expect(res.status).toBe(409)
    expect(mem.users.get(googleOnly.id)!.passwordHash).toBeNull()
  })

  it('menebak kata sandi saat ini dibatasi: percobaan ke-9 mendapat 429, dan yang benar pun ditolak sampai jendela lewat', async () => {
    const { app, advance } = makeTestApp({ users: [baseUser()] })
    const { token } = await session(app)
    for (let i = 0; i < 8; i++) expect((await changePw(app, token, { currentPassword: `tebakan-ke-${i}-salah`, newPassword: NEW_PASSWORD })).status).toBe(403)
    expect((await changePw(app, token, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(429)
    advance(16 * 60 * 1000)
    const fresh = await session(app)
    expect((await changePw(app, fresh.token, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(200)
  })

  it('/me dan login memberi hasPassword sesuai akun', async () => {
    const googleOnly = baseUser({ id: '55555555-5555-4555-8555-555555555555', email: 'g@studio.test', passwordHash: null, googleSub: 'g-2', studioId: OTHER_STUDIO })
    const { app } = makeTestApp({ users: [baseUser(), googleOnly] })
    const { token } = await session(app)
    const hasPw = async (t: string) =>
      ((await (await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${t}` } })).json()) as { user: { hasPassword: boolean } }).user.hasPassword
    expect(await hasPw(token)).toBe(true)
    const gToken = await signAccessToken(secretKey('rahasia-uji-yang-panjang-sekali-0123456789'), { userId: googleOnly.id, studioId: googleOnly.studioId }, new Date('2026-12-22T00:00:00Z'))
    expect(await hasPw(gToken)).toBe(false)
  })
})
