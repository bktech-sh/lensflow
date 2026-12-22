import { describe, expect, it } from 'vitest'
import { registerInput } from '@memora/shared'
import { ApiError } from '@/lib/api'
import { explainRegister } from '.'

describe('explainRegister', () => {
  it('403 = kode tidak valid, 409 = email terdaftar, 429 = terlalu banyak percobaan', () => {
    expect(explainRegister(new ApiError(403, 'x'))).toMatch(/kode undangan/i)
    expect(explainRegister(new ApiError(409, 'x'))).toMatch(/email itu sudah terdaftar/i)
    expect(explainRegister(new ApiError(429, 'x'))).toMatch(/terlalu banyak/i)
  })
  it('jaringan putus memakai pesan aslinya; galat lain mendapat pesan umum tanpa detail', () => {
    expect(explainRegister(new ApiError(0, 'Tidak bisa terhubung ke server.'))).toBe('Tidak bisa terhubung ke server.')
    expect(explainRegister(new ApiError(500, 'detail internal'))).toBe('Gagal mendaftar. Coba lagi.')
    expect(explainRegister(new Error('apa saja'))).toBe('Gagal mendaftar. Coba lagi.')
  })
})

describe('registerInput (skema bersama)', () => {
  const ok = { code: 'MEM-ABCD-EFGH-JKMN', name: 'Budi', studioName: 'Studio Budi', email: ' BUDI@Studio.Test ', password: 'kata-sandi-baru-12345' }
  it('menormalkan email dan menerima masukan yang benar', () => {
    expect(registerInput.parse(ok).email).toBe('budi@studio.test')
  })
  it('menolak kata sandi pendek, kode pendek, dan nama kosong', () => {
    for (const over of [{ password: 'pendek' }, { code: 'abc' }, { name: ' ' }, { studioName: '' }, { email: 'x' }]) {
      expect(registerInput.safeParse({ ...ok, ...over }).success).toBe(false)
    }
  })
})
