import { describe, expect, it } from 'vitest'
import { notificationEmailOf, notificationFormSchema, profileFormSchema } from './schemas'

describe('profileFormSchema', () => {
  it('memangkas spasi dan menerima isian wajar', () => {
    expect(profileFormSchema.parse({ name: '  Ari ', studioName: ' Studio Cila ' })).toEqual({ name: 'Ari', studioName: 'Studio Cila' })
  })
  it.each([
    [{ name: '   ', studioName: 'S' }, 'name'],
    [{ name: 'A', studioName: '' }, 'studioName'],
    [{ name: 'a'.repeat(101), studioName: 'S' }, 'name'],
  ])('menolak isian tidak valid %#', (value, field) => {
    const r = profileFormSchema.safeParse(value)
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0]!.path[0]).toBe(field)
  })
})

describe('notificationFormSchema', () => {
  it('saklar hidup dengan email valid: diterima, dan dikirim huruf kecil', () => {
    const v = notificationFormSchema.parse({ enabled: true, email: '  Foto@Cila.TEST ' })
    expect(notificationEmailOf(v)).toBe('foto@cila.test')
  })
  it('saklar hidup tanpa email atau dengan email salah: ditolak di kolom email', () => {
    for (const email of ['', '   ', 'bukan email', 'a@b']) {
      const r = notificationFormSchema.safeParse({ enabled: true, email })
      expect(r.success, email).toBe(false)
      if (!r.success) expect(r.error.issues[0]!.path).toEqual(['email'])
    }
  })
  it('saklar mati: email boleh kosong atau sisa isian, dan yang dikirim null', () => {
    for (const email of ['', 'sisa isian bukan email']) {
      const v = notificationFormSchema.parse({ enabled: false, email })
      expect(notificationEmailOf(v)).toBeNull()
    }
  })
})
