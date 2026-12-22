import { describe, expect, it } from 'vitest'
import { authOptions, googleSignupInput } from '@memora/shared'
import { ApiError } from '@/lib/api'
import { explainGoogleSignup } from './google-signup'

describe('explainGoogleSignup', () => {
  it('403 = pendaftaran ditutup, 409 = email dipakai akun lain, 401 = verifikasi gagal, 429 = terlalu banyak', () => {
    expect(explainGoogleSignup(new ApiError(403, 'x'))).toMatch(/ditutup/i)
    expect(explainGoogleSignup(new ApiError(409, 'x'))).toMatch(/sudah terdaftar dengan akun lain/i)
    expect(explainGoogleSignup(new ApiError(401, 'x'))).toMatch(/gagal diverifikasi/i)
    expect(explainGoogleSignup(new ApiError(429, 'x'))).toMatch(/terlalu banyak/i)
  })
  it('jaringan putus memakai pesan aslinya; galat lain tanpa detail internal', () => {
    expect(explainGoogleSignup(new ApiError(0, 'Tidak bisa terhubung ke server.'))).toBe('Tidak bisa terhubung ke server.')
    expect(explainGoogleSignup(new ApiError(500, 'detail internal'))).toBe('Gagal mendaftar dengan Google. Coba lagi.')
    expect(explainGoogleSignup(new Error('apa saja'))).toBe('Gagal mendaftar dengan Google. Coba lagi.')
  })
})

describe('skema bersama', () => {
  const base = { credential: 'c'.repeat(30), nonce: 'n'.repeat(20) }
  it('googleSignupInput mewajibkan acceptTerms tepat true', () => {
    expect(googleSignupInput.safeParse({ ...base, acceptTerms: true }).success).toBe(true)
    for (const v of [false, 'true', 1, undefined, null]) expect(googleSignupInput.safeParse({ ...base, acceptTerms: v }).success).toBe(false)
  })
  it('authOptions hanya menerima boolean', () => {
    expect(authOptions.safeParse({ openSignup: true }).success).toBe(true)
    expect(authOptions.safeParse({ openSignup: 'ya' }).success).toBe(false)
  })
})
