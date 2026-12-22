import { z } from 'zod';

export const authUser = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  studioId: z.string(),
  studioName: z.string(),
  /** False untuk akun yang hanya masuk lewat Google. Dipakai UI untuk menampilkan form ganti kata sandi. */
  hasPassword: z.boolean(),
});
export type AuthUser = z.infer<typeof authUser>;

/** Sesi yang dikembalikan API. Refresh token tidak ikut: ia hanya ada di cookie httpOnly. */
export const authSession = z.object({ accessToken: z.string().min(1), user: authUser });
export type AuthSession = z.infer<typeof authSession>;

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginInput>;

/** ID token dari Google Identity Services. API wajib memverifikasi tanda tangan, aud, iss, exp, email_verified, dan nonce. */
export const googleLoginInput = z.object({
  credential: z.string().min(20).max(8192),
  nonce: z.string().min(16).max(128),
});
export type GoogleLoginInput = z.infer<typeof googleLoginInput>;

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 200;

/** Profil yang boleh diubah sendiri: nama tampilan dan nama studio. Email dan slug diubah admin. */
export const updateProfileInput = z.object({
  name: z.string().trim().min(1).max(100),
  studioName: z.string().trim().min(1).max(100),
});
export type UpdateProfileInput = z.infer<typeof updateProfileInput>;

export const changePasswordInput = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX),
  newPassword: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
});
export type ChangePasswordInput = z.infer<typeof changePasswordInput>;

/** Pendaftaran fotografer baru. Hanya bisa dengan kode undangan dari admin. */
export const registerInput = z.object({
  code: z.string().trim().min(8).max(64),
  name: z.string().trim().min(1).max(100),
  studioName: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
});
export type RegisterInput = z.infer<typeof registerInput>;

/** Daftar terbuka lewat Google: sama dengan login Google, ditambah persetujuan Ketentuan Layanan yang eksplisit. */
export const googleSignupInput = googleLoginInput.extend({ acceptTerms: z.literal(true) });
export type GoogleSignupInput = z.infer<typeof googleSignupInput>;

/** Pilihan publik yang boleh diketahui web sebelum login. */
export const authOptions = z.object({ openSignup: z.boolean() });
export type AuthOptions = z.infer<typeof authOptions>;
