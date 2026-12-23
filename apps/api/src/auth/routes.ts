import { randomUUID } from 'node:crypto'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { changePasswordInput, emailCompleteInput, emailStartInput, googleLoginInput, googleSignupInput, loginInput, updateProfileInput, type AuthOptions, type AuthSession } from '@memora/shared'
import type { EmailSender } from '../notifications/email.js'
import { accountMark, emailLinkMessage, signEmailLink, verifyEmailLink } from './email-link.js'
import { dummyHash, hashPassword, verifyPassword } from './password.js'
import { defaultStudioName, newStudioSlug } from './slug.js'
import type { RateLimiter } from './rate-limit.js'
import type { GoogleIdentity, GoogleVerifier } from './google.js'
import type { AuthStore, UserRecord } from './store.js'
import {
  hashRefreshToken,
  newRefreshToken,
  REFRESH_TTL_MS,
  signAccessToken,
  verifyAccessToken,
} from './tokens.js'

export const REFRESH_COOKIE = 'lf_refresh'
const COOKIE_PATH = '/api/auth'
/** Token lama yang dipakai ulang dalam jendela ini dianggap balapan (dua tab), bukan pencurian. */
const REUSE_GRACE_MS = 10_000
const WINDOW_MS = 15 * 60 * 1000

export interface AuthDeps {
  store: AuthStore
  /** Null bila GOOGLE_CLIENT_ID tidak diisi. */
  google: GoogleVerifier | null
  /** Daftar terbuka lewat Google (env OPEN_SIGNUP). Bawaan mati. */
  openSignup?: boolean
  /** Null atau kosong bila server tidak bisa mengirim email: daftar lewat email dan atur ulang sandi mati. */
  emailSender?: EmailSender | null
  jwtKey: Uint8Array
  cookieSecure: boolean
  webOrigins: string[]
  limiter: RateLimiter
  /** Alamat klien untuk pembatasan laju. Disuntikkan karena bergantung pada proxy di depan API. */
  clientIp: (c: Context) => string
  now?: () => Date
}

export interface AuthContext {
  userId: string
  studioId: string
  user: UserRecord
}
export type AuthEnv = { Variables: { auth: AuthContext } }

const bad = (c: Context) => c.json({ error: 'permintaan tidak valid' }, 400)

export function createAuthRoutes(deps: AuthDeps) {
  const { store, google, jwtKey, cookieSecure, webOrigins, limiter, clientIp } = deps
  const openSignup = deps.openSignup === true
  const emailSender = deps.emailSender ?? null
  const now = deps.now ?? (() => new Date())
  const app = new Hono<AuthEnv>()

  app.use('*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'permintaan terlalu besar' }, 413) }))
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  const publicUser = (u: UserRecord): AuthSession['user'] => ({
    id: u.id,
    email: u.email,
    name: u.name,
    studioId: u.studioId,
    studioName: u.studioName,
    hasPassword: u.passwordHash !== null,
  })

  const setRefreshCookie = (c: Context, token: string, expires: Date) =>
    setCookie(c, REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: 'Lax',
      path: COOKIE_PATH,
      expires,
    })
  const clearRefreshCookie = (c: Context) => deleteCookie(c, REFRESH_COOKIE, { path: COOKIE_PATH, secure: cookieSecure })

  /** Sesi baru: access token + refresh token pada keluarga (login baru = keluarga baru). */
  async function startSession(c: Context, user: UserRecord, status: 200 | 201 = 200) {
    const t = now()
    const refresh = newRefreshToken()
    const expiresAt = new Date(t.getTime() + REFRESH_TTL_MS)
    await store.createRefresh({ userId: user.id, tokenHash: hashRefreshToken(refresh), familyId: randomUUID(), expiresAt })
    setRefreshCookie(c, refresh, expiresAt)
    const accessToken = await signAccessToken(jwtKey, { userId: user.id, studioId: user.studioId }, t)
    return c.json({ accessToken, user: publicUser(user) } satisfies AuthSession, status)
  }

  /**
   * Endpoint yang membaca cookie harus menolak permintaan lintas situs. SameSite=Lax sudah menahan POST lintas situs;
   * pemeriksaan Origin ini lapisan kedua. Klien non-browser tidak mengirim Origin dan tetap boleh.
   */
  const sameOriginOnly: MiddlewareHandler = async (c, next) => {
    const origin = c.req.header('Origin')
    if (origin && !webOrigins.includes(origin)) return c.json({ error: 'asal tidak diizinkan' }, 403)
    await next()
  }

  app.post('/login', async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = loginInput.safeParse(body)
    if (!parsed.success) return bad(c)
    const { email, password } = parsed.data

    const ip = clientIp(c)
    if (!limiter.take(`login:ip:${ip}`, 30, WINDOW_MS) || !limiter.take(`login:email:${email}`, 8, WINDOW_MS)) {
      return c.json({ error: 'terlalu banyak percobaan' }, 429)
    }

    const user = await store.userByEmail(email)
    // Selalu menghitung hash agar waktu respons sama, ada atau tidaknya akun.
    const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash()), password)
    if (!user || !user.passwordHash || !ok) return c.json({ error: 'email atau kata sandi salah' }, 401)

    limiter.reset(`login:email:${email}`)
    return startSession(c, user)
  })

  /** Alasan di log server saja (nama galat dan klaim yang ditolak), tidak pernah token atau isinya, dan tidak ke klien. */
  const verifyGoogle = async (credential: string, nonce: string): Promise<GoogleIdentity | null> => {
    try {
      return await google!(credential, nonce)
    } catch (err) {
      const e = err as { code?: unknown; claim?: unknown; message?: unknown }
      console.error('[auth/google] ditolak:', typeof e.code === 'string' ? e.code : 'galat', typeof e.claim === 'string' ? `klaim=${e.claim}` : '', typeof e.message === 'string' ? e.message.slice(0, 120) : '')
      return null
    }
  }

  /**
   * Akun yang sudah ada untuk identitas Google ini: lewat sub, atau lewat email lalu mengunci sub-nya (email Google sudah
   * terverifikasi). 'conflict' bila email itu sudah terkunci ke identitas Google lain. null bila belum ada akun.
   */
  async function existingGoogleUser(identity: GoogleIdentity): Promise<UserRecord | 'conflict' | null> {
    const bySub = await store.userByGoogleSub(identity.sub)
    if (bySub) return bySub
    const byEmail = await store.userByEmail(identity.email)
    if (!byEmail) return null
    if (byEmail.googleSub) return 'conflict'
    if (!(await store.linkGoogleSub(byEmail.id, identity.sub))) return 'conflict'
    return { ...byEmail, googleSub: identity.sub }
  }

  // Pilihan publik untuk web: apakah daftar terbuka sedang dibuka.
  app.get('/options', (c) => c.json({ openSignup, emailAuth: emailSender !== null } satisfies AuthOptions))

  app.post('/google', async (c) => {
    if (!google) return c.json({ error: 'login Google tidak aktif' }, 503)
    const body = await c.req.json().catch(() => null)
    const parsed = googleLoginInput.safeParse(body)
    if (!parsed.success) return bad(c)

    if (!limiter.take(`google:ip:${clientIp(c)}`, 30, WINDOW_MS)) return c.json({ error: 'terlalu banyak percobaan' }, 429)

    const identity = await verifyGoogle(parsed.data.credential, parsed.data.nonce)
    if (!identity) return c.json({ error: 'verifikasi Google gagal' }, 401)

    // Login hanya untuk akun yang sudah ada. Identitas Google yang sudah terkunci ke akun lain tidak bisa dipakai ulang.
    const user = await existingGoogleUser(identity)
    if (!user || user === 'conflict') return c.json({ error: 'akun belum terdaftar' }, 403)
    return startSession(c, user)
  })

  // Daftar terbuka: siapa pun dengan akun Google boleh membuat studio sendiri (paket Gratis), asal saklar OPEN_SIGNUP menyala
  // dan ketentuan layanan disetujui secara eksplisit. Akun yang sudah ada diperlakukan sebagai login biasa.
  app.post('/google/signup', async (c) => {
    if (!google) return c.json({ error: 'login Google tidak aktif' }, 503)
    if (!openSignup) return c.json({ error: 'pendaftaran terbuka belum dibuka', code: 'signup_closed' }, 403)
    const parsed = googleSignupInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return bad(c)

    if (!limiter.take(`google-signup:ip:${clientIp(c)}`, 10, WINDOW_MS)) return c.json({ error: 'terlalu banyak percobaan' }, 429)

    const identity = await verifyGoogle(parsed.data.credential, parsed.data.nonce)
    if (!identity) return c.json({ error: 'verifikasi Google gagal' }, 401)

    const conflict = () => c.json({ error: 'email itu sudah terdaftar dengan akun lain' }, 409)
    const existing = await existingGoogleUser(identity)
    if (existing === 'conflict') return conflict()
    if (existing) return startSession(c, existing)

    const studioName = defaultStudioName(identity.name, identity.email)
    const res = await store.registerWithGoogle({
      sub: identity.sub,
      email: identity.email,
      name: identity.name ?? null,
      studioName,
      newSlug: () => newStudioSlug(studioName),
      now: now(),
    })
    if (res.ok) return startSession(c, res.user, 201)
    // Tabrakan balapan: dua permintaan untuk identitas yang sama. Yang kedua cukup masuk ke akun yang baru jadi.
    const again = await existingGoogleUser(identity)
    if (again && again !== 'conflict') return startSession(c, again)
    return conflict()
  })

  // Kirim link ke email. Jawabannya selalu sama, ada atau tidaknya akun, dan pengiriman tidak ditunggu,
  // supaya isi maupun lama jawaban tidak bisa dipakai menebak siapa yang terdaftar.
  app.post('/email/start', async (c) => {
    if (!emailSender) return c.json({ error: 'pengiriman email belum aktif' }, 503)
    const parsed = emailStartInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return bad(c)
    const { email } = parsed.data
    // Batas global menjaga kuota email bila ada yang berganti-ganti IP dan alamat.
    if (!limiter.take(`email:ip:${clientIp(c)}`, 5, WINDOW_MS) || !limiter.take(`email:to:${email}`, 3, WINDOW_MS) || !limiter.take('email:all', 100, WINDOW_MS)) {
      return c.json({ error: 'terlalu banyak percobaan' }, 429)
    }
    const user = await store.userByEmail(email)
    if (user || openSignup) {
      const token = await signEmailLink(jwtKey, email, user, now())
      void emailSender
        .send(emailLinkMessage(webOrigins[0] ?? '', email, user ? 'reset' : 'new', token))
        .catch((e: unknown) => console.error('[auth/email] gagal kirim:', e instanceof Error ? e.message : 'galat'))
    }
    return c.body(null, 204)
  })

  app.post('/email/complete', async (c) => {
    const parsed = emailCompleteInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return bad(c)
    if (!limiter.take(`email-done:ip:${clientIp(c)}`, 10, WINDOW_MS)) return c.json({ error: 'terlalu banyak percobaan' }, 429)
    const { token, password, name, acceptTerms } = parsed.data

    const expired = () => c.json({ error: 'link sudah tidak berlaku', code: 'link_expired' }, 410)
    const link = await verifyEmailLink(jwtKey, token, now())
    if (!link) return expired()
    const user = await store.userByEmail(link.email)
    if (accountMark(user) !== link.mark) return expired()

    if (user) {
      const passwordHash = await hashPassword(password)
      // Sekaligus mencabut semua sesi lama.
      if (!(await store.changePassword(user.id, passwordHash, now()))) return expired()
      limiter.reset(`login:email:${user.email}`)
      return startSession(c, { ...user, passwordHash })
    }

    if (!openSignup) return c.json({ error: 'pendaftaran terbuka belum dibuka', code: 'signup_closed' }, 403)
    if (!name || !acceptTerms) return bad(c)
    const studioName = defaultStudioName(name, link.email)
    const res = await store.registerWithPassword({
      email: link.email,
      passwordHash: await hashPassword(password),
      name,
      studioName,
      newSlug: () => newStudioSlug(studioName),
      now: now(),
    })
    return res.ok ? startSession(c, res.user, 201) : expired()
  })

  app.post('/refresh', sameOriginOnly, async (c) => {
    const token = getCookie(c, REFRESH_COOKIE)
    if (!token) return c.json({ error: 'tidak ada sesi' }, 401)
    const t = now()

    const rec = await store.refreshByHash(hashRefreshToken(token))
    if (!rec || rec.expiresAt <= t) {
      clearRefreshCookie(c)
      return c.json({ error: 'sesi berakhir' }, 401)
    }
    if (rec.revokedAt) {
      // Balapan (dua tab): tolak tanpa menyentuh cookie, karena cookie di browser mungkin sudah berisi token baru.
      if (t.getTime() - rec.revokedAt.getTime() <= REUSE_GRACE_MS) return c.json({ error: 'sesi berakhir' }, 401)
      // Token lama dipakai ulang di luar jendela: anggap bocor dan cabut seluruh keluarga.
      await store.revokeFamily(rec.familyId, t)
      clearRefreshCookie(c)
      return c.json({ error: 'sesi berakhir' }, 401)
    }

    const user = await store.userById(rec.userId)
    if (!user) {
      await store.revokeFamily(rec.familyId, t)
      clearRefreshCookie(c)
      return c.json({ error: 'sesi berakhir' }, 401)
    }

    const next = newRefreshToken()
    const expiresAt = new Date(t.getTime() + REFRESH_TTL_MS)
    const rotated = await store.rotateRefresh(
      rec.id,
      { userId: user.id, tokenHash: hashRefreshToken(next), familyId: rec.familyId, expiresAt },
      t
    )
    if (!rotated) return c.json({ error: 'sesi berakhir' }, 401)

    setRefreshCookie(c, next, expiresAt)
    const accessToken = await signAccessToken(jwtKey, { userId: user.id, studioId: user.studioId }, t)
    return c.json({ accessToken, user: publicUser(user) } satisfies AuthSession)
  })

  app.post('/logout', sameOriginOnly, async (c) => {
    const token = getCookie(c, REFRESH_COOKIE)
    if (token) {
      const rec = await store.refreshByHash(hashRefreshToken(token))
      if (rec) await store.revokeFamily(rec.familyId, now())
    }
    clearRefreshCookie(c)
    return c.body(null, 204)
  })

  const guard = requireAuth({ store, jwtKey, now })

  app.get('/me', guard, (c) => c.json({ user: publicUser(c.get('auth').user) }))

  // Pengaturan akun. Studio yang diubah selalu studio milik pengguna yang login (dari database), bukan dari body.
  app.patch('/me', guard, async (c) => {
    const parsed = updateProfileInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return bad(c)
    const { userId } = c.get('auth')
    if (!(await store.updateProfile(userId, parsed.data))) return c.json({ error: 'perlu masuk' }, 401)
    const fresh = await store.userById(userId)
    if (!fresh) return c.json({ error: 'perlu masuk' }, 401)
    return c.json({ user: publicUser(fresh) })
  })

  // Ganti kata sandi: wajib kata sandi saat ini. Semua sesi lama dicabut, lalu perangkat ini mendapat sesi baru.
  app.post('/password', guard, async (c) => {
    const parsed = changePasswordInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return bad(c)
    const { currentPassword, newPassword } = parsed.data
    const { user } = c.get('auth')

    if (!limiter.take(`password:user:${user.id}`, 8, WINDOW_MS)) return c.json({ error: 'terlalu banyak percobaan' }, 429)
    if (!user.passwordHash) return c.json({ error: 'akun ini masuk lewat Google dan tidak punya kata sandi' }, 409)
    // 403, bukan 401: 401 berarti sesi habis dan membuat dashboard mengeluarkan pengguna.
    if (!(await verifyPassword(user.passwordHash, currentPassword))) return c.json({ error: 'kata sandi saat ini salah' }, 403)
    if (newPassword === currentPassword) return c.json({ error: 'kata sandi baru harus berbeda dari yang lama' }, 400)

    const passwordHash = await hashPassword(newPassword)
    if (!(await store.changePassword(user.id, passwordHash, now()))) return c.json({ error: 'perlu masuk' }, 401)
    limiter.reset(`password:user:${user.id}`)
    return startSession(c, { ...user, passwordHash })
  })

  return app
}

/**
 * Penjaga rute. Memuat pengguna dari database di setiap permintaan, jadi akun yang dihapus kehilangan akses
 * seketika, tanpa menunggu access token kedaluwarsa. studioId diambil dari database, bukan dari token.
 */
export function requireAuth(deps: { store: AuthStore; jwtKey: Uint8Array; now?: () => Date }): MiddlewareHandler<AuthEnv> {
  const now = deps.now ?? (() => new Date())
  return async (c, next) => {
    const header = c.req.header('Authorization') ?? ''
    const m = /^Bearer (\S+)$/.exec(header)
    const claims = m?.[1] ? await verifyAccessToken(deps.jwtKey, m[1], now()) : null
    const user = claims ? await deps.store.userById(claims.userId) : null
    if (!user) return c.json({ error: 'perlu masuk' }, 401, { 'WWW-Authenticate': 'Bearer' })
    c.set('auth', { userId: user.id, studioId: user.studioId, user })
    await next()
  }
}
