import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { explainSignIn } from './user-auth-form'

describe('explainSignIn', () => {
  it('Google 403 saat daftar tertutup: minta hubungi admin', () => {
    expect(explainSignIn(new ApiError(403, 'x'), true, false)).toBe('Akun Google ini belum terdaftar. Hubungi admin Memora.')
    expect(explainSignIn(new ApiError(403, 'x'), true)).toBe('Akun Google ini belum terdaftar. Hubungi admin Memora.')
  })
  it('Google 403 saat daftar terbuka: arahkan ke Daftar, tidak menyebut admin', () => {
    const m = explainSignIn(new ApiError(403, 'x'), true, true)
    expect(m).toMatch(/Daftar/)
    expect(m).not.toMatch(/admin/i)
  })
  it('403 pada login kata sandi tidak memakai pesan Google', () => {
    expect(explainSignIn(new ApiError(403, 'x'), false, true)).toBe('Gagal masuk. Coba lagi.')
  })
  it('galat lain tidak berubah oleh saklar', () => {
    for (const open of [false, true]) {
      expect(explainSignIn(new ApiError(401, 'x'), true, open)).toBe('Login Google gagal diverifikasi. Coba lagi.')
      expect(explainSignIn(new ApiError(401, 'x'), false, open)).toBe('Email atau kata sandi salah.')
      expect(explainSignIn(new ApiError(429, 'x'), false, open)).toMatch(/terlalu banyak/i)
      expect(explainSignIn(new ApiError(0, 'Tidak bisa terhubung.'), true, open)).toBe('Tidak bisa terhubung.')
      expect(explainSignIn(new Error('apa saja'), true, open)).toBe('Gagal masuk. Coba lagi.')
    }
  })
})
