import { z } from 'zod'

export const profileFormSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(100, 'Maksimal 100 karakter.'),
  studioName: z.string().trim().min(1, 'Nama studio wajib diisi.').max(100, 'Maksimal 100 karakter.'),
})
export type ProfileForm = z.infer<typeof profileFormSchema>

/** Saklar mati = email dikosongkan (disimpan null). Saklar hidup wajib email yang valid. */
export const notificationFormSchema = z
  .object({ enabled: z.boolean(), email: z.string().trim().max(254, 'Maksimal 254 karakter.') })
  .refine((v) => !v.enabled || z.email().safeParse(v.email).success, { path: ['email'], message: 'Masukkan email yang valid.' })
export type NotificationForm = z.infer<typeof notificationFormSchema>

/** Nilai yang dikirim ke API: null bila mati, email huruf kecil bila hidup. */
export const notificationEmailOf = (v: NotificationForm): string | null => (v.enabled ? v.email.trim().toLowerCase() : null)
