import { describe, expect, it } from 'vitest'
import { notificationEmailOf, notificationFormSchema, passwordFormSchema, profileFormSchema } from './schemas'

const pw = (over: Partial<{ currentPassword: string; newPassword: string; confirm: string }> = {}) =>
  passwordFormSchema.safeParse({ currentPassword: 'sandi-lama-saya', newPassword: 'sandi-baru-yang-panjang', confirm: 'sandi-baru-yang-panjang', ...over })
const firstIssue = (r: ReturnType<typeof pw>) => (r.success ? null : { path: r.error.issues[0]!.path.join('.'), message: r.error.issues[0]!.message })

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

describe('passwordFormSchema', () => {
  it('menerima kata sandi baru yang cukup panjang dan terkonfirmasi', () => {
    expect(pw().success).toBe(true)
  })
  it('menolak yang kurang dari 12 karakter', () => {
    expect(firstIssue(pw({ newPassword: 'pendek-123', confirm: 'pendek-123' }))).toMatchObject({ path: 'newPassword' })
  })
  it('menolak konfirmasi yang tidak sama', () => {
    expect(firstIssue(pw({ confirm: 'sandi-baru-yang-panjang!' }))).toEqual({ path: 'confirm', message: 'Konfirmasi tidak sama.' })
  })
  it('menolak kata sandi baru yang sama dengan yang lama', () => {
    expect(firstIssue(pw({ currentPassword: 'sandi-baru-yang-panjang' }))).toMatchObject({ path: 'newPassword' })
  })
  it('wajib mengisi kata sandi saat ini', () => {
    expect(firstIssue(pw({ currentPassword: '' }))).toMatchObject({ path: 'currentPassword' })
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
