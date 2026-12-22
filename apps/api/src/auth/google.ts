import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type KeyObject, type CryptoKey } from 'jose'

export interface GoogleIdentity {
  sub: string
  email: string
  /** Nama dari profil Google (klaim `name`), bila ada. Dipakai sebagai nama awal akun baru. */
  name?: string | null
}

export type GoogleVerifier = (credential: string, nonce: string) => Promise<GoogleIdentity>

const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs'
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com']

/**
 * Memverifikasi ID token Google: tanda tangan (JWKS Google), issuer, audience (Client ID kita), masa berlaku,
 * email_verified, dan nonce. Melempar error untuk semua kegagalan.
 * `keys` hanya untuk tes; produksi memakai JWKS Google.
 */
export function createGoogleVerifier(
  clientId: string,
  keys: JWTVerifyGetKey | KeyObject | CryptoKey | Uint8Array = createRemoteJWKSet(new URL(GOOGLE_JWKS)),
  now: () => Date = () => new Date()
): GoogleVerifier {
  return async (credential, nonce) => {
    const { payload } = await jwtVerify(credential, keys as JWTVerifyGetKey, {
      issuer: ISSUERS,
      audience: clientId,
      algorithms: ['RS256'],
      currentDate: now(),
    })
    if (payload.nonce !== nonce) throw new Error('nonce tidak cocok')
    if (payload.email_verified !== true) throw new Error('email Google belum terverifikasi')
    if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('sub kosong')
    if (typeof payload.email !== 'string' || !payload.email) throw new Error('email kosong')
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
    return { sub: payload.sub, email: payload.email.trim().toLowerCase(), name: name || null }
  }
}
