import { hash, verify, type Algorithm } from '@node-rs/argon2'
import { PASSWORD_MAX } from '@lensaflow/shared'

// Parameter bawaan @node-rs/argon2 untuk Argon2id: m=19 MiB, t=2, p=1 (sesuai rekomendasi OWASP).
// Algorithm adalah const enum ambient, tidak bisa diimpor sebagai nilai di sini. 2 = Argon2id (diperiksa di tes).
const opts = { algorithm: 2 as Algorithm } as const

export const MAX_PASSWORD_LENGTH = PASSWORD_MAX

export const hashPassword = (password: string) => hash(password, opts)

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, password)
  } catch {
    return false
  }
}

let dummy: Promise<string> | undefined
/** Hash palsu untuk menyamakan waktu respons saat email tidak ada, supaya tidak bisa dipakai menebak akun terdaftar. */
export function dummyHash(): Promise<string> {
  dummy ??= hash('tidak-dipakai-untuk-apa-apa', opts)
  return dummy
}
