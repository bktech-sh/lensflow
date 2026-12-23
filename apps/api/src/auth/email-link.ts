import { createHash, createHmac } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'
import { renderEmail } from '../notifications/email-layout.js'
import type { Email } from '../notifications/email.js'
import type { UserRecord } from './store.js'

/**
 * Link email untuk daftar dan atur ulang kata sandi. Tanpa tabel: token bertanda tangan yang memuat "sidik" keadaan akun.
 * Begitu kata sandi dipasang (akun dibuat atau diganti) sidiknya berubah, jadi link hanya bisa dipakai sekali.
 * Akun baru dibuat SETELAH pemilik email membuka link, jadi orang lain tidak bisa memesan email yang bukan miliknya.
 */
export const EMAIL_LINK_TTL_SECONDS = 30 * 60
export type EmailLinkKind = 'new' | 'reset'

// Kunci turunan: token link tidak bisa dipakai sebagai access token, dan sebaliknya.
const linkKey = (jwtKey: Uint8Array) => createHmac('sha256', jwtKey).update('memora-email-link').digest()

export const accountMark = (u: UserRecord | null) =>
  u ? createHash('sha256').update(`${u.id}:${u.passwordHash ?? ''}`).digest('base64url').slice(0, 22) : 'baru'

export function signEmailLink(jwtKey: Uint8Array, email: string, user: UserRecord | null, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000)
  return new SignJWT({ kind: (user ? 'reset' : 'new') satisfies EmailLinkKind, mark: accountMark(user) })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(email)
    .setIssuedAt(iat)
    .setExpirationTime(iat + EMAIL_LINK_TTL_SECONDS)
    .sign(linkKey(jwtKey))
}

export async function verifyEmailLink(jwtKey: Uint8Array, token: string, now: Date): Promise<{ email: string; mark: string } | null> {
  try {
    const { payload } = await jwtVerify(token, linkKey(jwtKey), { algorithms: ['HS256'], currentDate: now })
    if (typeof payload.sub !== 'string' || typeof payload.mark !== 'string') return null
    return { email: payload.sub, mark: payload.mark }
  } catch {
    return null
  }
}

/** Token diletakkan di fragmen (#), yang tidak dikirim browser ke server mana pun sehingga tidak masuk log. */
export function emailLinkMessage(webOrigin: string, to: string, kind: EmailLinkKind, token: string): Email {
  const link = `${webOrigin}/set-password#token=${token}`
  const isNew = kind === 'new'
  const subject = isNew ? 'Selesaikan pendaftaran Memora' : 'Atur kata sandi Memora'
  const content = renderEmail(webOrigin, {
    heading: isNew ? 'Satu langkah lagi' : 'Kata sandi baru',
    lines: [isNew ? 'Buka link ini untuk membuat akun Memora kamu.' : 'Buka link ini untuk memasang kata sandi baru.'],
    button: { label: isNew ? 'Buat akun' : 'Pasang kata sandi', url: link },
    note: 'Link berlaku 30 menit dan hanya bisa dipakai sekali. Kalau bukan kamu yang meminta, abaikan email ini.',
  })
  return { to, subject, ...content }
}
