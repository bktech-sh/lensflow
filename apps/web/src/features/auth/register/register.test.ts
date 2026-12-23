import { describe, expect, it } from 'vitest'
import { registerInput } from '@memora/shared'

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
