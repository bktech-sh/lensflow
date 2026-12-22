import { createHash, randomBytes } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'

const ISSUER = 'lensaflow'
const AUDIENCE = 'lensaflow-api'

export const ACCESS_TTL_SECONDS = 15 * 60
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000

export interface AccessClaims {
  userId: string
  studioId: string
}

export function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

export function signAccessToken(key: Uint8Array, claims: AccessClaims, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000)
  return new SignJWT({ sid: claims.studioId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ACCESS_TTL_SECONDS)
    .sign(key)
}

/** Mengembalikan null untuk token yang rusak, kedaluwarsa, atau bukan buatan kita. */
export async function verifyAccessToken(key: Uint8Array, token: string, now: Date): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
      currentDate: now,
    })
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null
    return { userId: payload.sub, studioId: payload.sid }
  } catch {
    return null
  }
}

/** Refresh token: 256 bit acak. Yang disimpan di database hanya hash-nya. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url')
}
export const hashRefreshToken = (token: string) => createHash('sha256').update(token).digest('hex')
