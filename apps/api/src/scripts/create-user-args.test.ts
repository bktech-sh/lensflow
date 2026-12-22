import { describe, expect, it } from 'vitest'
import { parseCreateUserArgs } from './create-user-args.js'

describe('parseCreateUserArgs', () => {
  it('menerima argumen lengkap dan merapikan email', () => {
    expect(parseCreateUserArgs(['--email', ' Ari@Studio.Test ', '--studio', 'Studio Ari', '--slug', 'studio-ari', '--name', 'Ari'])).toEqual({
      email: 'ari@studio.test', studio: 'Studio Ari', slug: 'studio-ari', name: 'Ari', googleOnly: false,
    })
  })
  it('--google-only tanpa nilai', () => {
    expect(parseCreateUserArgs(['--email', 'a@b.co', '--studio', 'S', '--slug', 's', '--google-only']).googleOnly).toBe(true)
  })
  it('menolak slug jelek, email salah, argumen asing, dan opsi tanpa nilai', () => {
    const ok = ['--email', 'a@b.co', '--studio', 'S']
    expect(() => parseCreateUserArgs([...ok, '--slug', 'Studio Ari'])).toThrow(/slug/)
    expect(() => parseCreateUserArgs(['--email', 'bukan-email', '--studio', 'S', '--slug', 's'])).toThrow(/email/)
    expect(() => parseCreateUserArgs([...ok, '--slug', 's', 'sisa'])).toThrow(/tidak dikenal/)
    expect(() => parseCreateUserArgs([...ok, '--slug'])).toThrow(/butuh nilai/)
    expect(() => parseCreateUserArgs(['--email', 'a@b.co', '--slug', 's'])).toThrow(/studio/)
  })
  it('kata sandi tidak boleh lewat argumen (akan masuk riwayat shell)', () => {
    expect(() => parseCreateUserArgs(['--email', 'a@b.co', '--studio', 'S', '--slug', 's', '--password', 'rahasia'])).toThrow(/tidak diterima lewat argumen/)
  })
  it('menolak opsi yang tidak dikenal', () => {
    expect(() => parseCreateUserArgs(['--email', 'a@b.co', '--studio', 'S', '--slug', 's', '--role', 'admin'])).toThrow(/tidak dikenal/)
  })
})
