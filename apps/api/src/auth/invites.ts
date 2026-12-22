import { createHash, randomInt } from 'node:crypto'

// 30 karakter tanpa yang mudah tertukar saat diketik atau dibaca (0/O, 1/I/L, U).
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
const BODY_LEN = 12
const PREFIX = 'MEM'

/** Kode acak 12 karakter (sekitar 58 bit), ditampilkan sebagai MEM-XXXX-XXXX-XXXX. */
export function generateInviteCode(): string {
  let body = ''
  for (let i = 0; i < BODY_LEN; i++) body += ALPHABET[randomInt(ALPHABET.length)]
  return `${PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`
}

/** Huruf besar, tanpa spasi atau tanda hubung, awalan MEM boleh ada atau tidak. Kosong bila bentuknya salah. */
export function normalizeInviteCode(input: string): string {
  let s = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (s.length === BODY_LEN + PREFIX.length && s.startsWith(PREFIX)) s = s.slice(PREFIX.length)
  if (s.length !== BODY_LEN) return ''
  for (const ch of s) if (!ALPHABET.includes(ch)) return ''
  return s
}

/** Yang disimpan di database. Kode asli tidak pernah disimpan. */
export const hashInviteCode = (normalized: string) => createHash('sha256').update(`memora-invite:${normalized}`).digest('hex')

export type InviteStatus = 'aktif' | 'habis' | 'kedaluwarsa' | 'dicabut'

export function inviteStatus(
  r: { usedCount: number; maxUses: number; expiresAt: Date | null; revokedAt: Date | null },
  now: Date
): InviteStatus {
  if (r.revokedAt) return 'dicabut'
  if (r.expiresAt && r.expiresAt <= now) return 'kedaluwarsa'
  if (r.usedCount >= r.maxUses) return 'habis'
  return 'aktif'
}
