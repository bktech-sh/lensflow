import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { explainSignIn } from './user-auth-form'

describe('explainSignIn', () => {
  it('403 saat daftar tertutup: minta hubungi admin', () => {
    expect(explainSignIn(new ApiError(403, 'x'), false)).toBe('Akun Google ini belum terdaftar. Hubungi admin Memora.')
    expect(explainSignIn(new ApiError(403, 'x'))).toBe('Akun Google ini belum terdaftar. Hubungi admin Memora.')
  })
  it('403 saat daftar terbuka: arahkan ke Daftar, tidak menyebut admin', () => {
    const m = explainSignIn(new ApiError(403, 'x'), true)
    expect(m).toMatch(/Daftar/)
    expect(m).not.toMatch(/admin/i)
  })
  it('galat lain tidak berubah oleh saklar', () => {
    for (const open of [false, true]) {
      expect(explainSignIn(new ApiError(401, 'x'), open)).toBe('Login Google gagal diverifikasi. Coba lagi.')
      expect(explainSignIn(new ApiError(429, 'x'), open)).toMatch(/terlalu banyak/i)
      expect(explainSignIn(new ApiError(0, 'Tidak bisa terhubung.'), open)).toBe('Tidak bisa terhubung.')
      expect(explainSignIn(new Error('apa saja'), open)).toBe('Gagal masuk. Coba lagi.')
    }
  })
})
