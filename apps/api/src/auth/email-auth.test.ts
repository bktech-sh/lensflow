import { describe, expect, it } from 'vitest'
import { authSession } from '@memora/shared'
import { makeTestApp, post } from './testing.js'

const PASSWORD = 'sandi-panjang-sekali-1'
const EMAIL = 'baru@studio.test'

type T = ReturnType<typeof makeTestApp>
const linkToken = (t: T) => /#token=(\S+)/.exec(t.sentEmails.at(-1)!.text)![1]!
const start = (t: T, email = EMAIL) => post(t.app, '/api/auth/email/start', { email })
const complete = (t: T, body: Record<string, unknown>) => post(t.app, '/api/auth/email/complete', body)
const signup = { password: PASSWORD, name: 'Ari', acceptTerms: true }

describe('daftar lewat email', () => {
  it('akun baru dibuat hanya setelah link dipakai, sekali saja, lalu bisa masuk', async () => {
    const t = makeTestApp({ openSignup: true })
    expect((await start(t)).status).toBe(204)
    expect(t.mem.users.size).toBe(0)
    const token = linkToken(t)

    const res = await complete(t, { token, ...signup })
    expect(res.status).toBe(201)
    expect(authSession.parse(await res.json()).user.email).toBe(EMAIL)
    expect((await complete(t, { token, ...signup })).status).toBe(410)
    expect((await post(t.app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).status).toBe(200)
  })

  it('link reset mengganti sandi dan mati setelah dipakai', async () => {
    const t = makeTestApp({ openSignup: true })
    await start(t)
    await complete(t, { token: linkToken(t), ...signup })
    await start(t)
    const token = linkToken(t)
    expect((await complete(t, { token, password: 'sandi-pengganti-yang-baru' })).status).toBe(200)
    expect((await complete(t, { token, password: PASSWORD })).status).toBe(410)
    expect((await post(t.app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).status).toBe(401)
  })

  it('link kedaluwarsa dan token rusak ditolak', async () => {
    const t = makeTestApp({ openSignup: true })
    await start(t)
    const token = linkToken(t)
    t.advance(31 * 60 * 1000)
    expect((await complete(t, { token, ...signup })).status).toBe(410)
    expect((await complete(t, { token: 'x'.repeat(40), ...signup })).status).toBe(410)
  })

  it('daftar tertutup: tidak ada email untuk alamat tak dikenal, jawabannya tetap sama', async () => {
    const t = makeTestApp({ openSignup: false })
    expect((await start(t)).status).toBe(204)
    expect(t.sentEmails).toHaveLength(0)
  })

  it('syarat harus disetujui, dan tanpa pengirim email fiturnya mati', async () => {
    const t = makeTestApp({ openSignup: true })
    await start(t)
    expect((await complete(t, { token: linkToken(t), password: PASSWORD, name: 'Ari' })).status).toBe(400)
    const off = makeTestApp({ openSignup: true, emailSender: null })
    expect((await start(off)).status).toBe(503)
    expect(await (await off.app.request('/api/auth/options')).json()).toEqual({ openSignup: true, emailAuth: false })
  })

  it('permintaan beruntun ke satu alamat dibatasi', async () => {
    const t = makeTestApp({ openSignup: true })
    for (let i = 0; i < 3; i++) expect((await start(t)).status).toBe(204)
    expect((await start(t)).status).toBe(429)
  })
})
