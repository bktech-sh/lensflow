import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { explainEmail } from './email-errors'

describe('explainEmail', () => {
  it('menerjemahkan status, tanpa membocorkan detail server', () => {
    expect(explainEmail(new ApiError(401, 'x'))).toBe('Email atau kata sandi salah.')
    expect(explainEmail(new ApiError(410, 'x'))).toMatch(/link baru/i)
    expect(explainEmail(new ApiError(500, 'detail internal'))).toBe('Gagal. Coba lagi.')
  })
})
