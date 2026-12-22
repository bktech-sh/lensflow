import { z } from 'zod'
import { authSession, authUser, type ChangePasswordInput, type GoogleLoginInput, type GoogleSignupInput, type LoginInput, type RegisterInput, type UpdateProfileInput } from '@memora/shared'
import { api } from '@/lib/api'
import { cancelRefresh, refreshSession } from '@/lib/refresh'
import { useAuthStore } from '@/stores/auth-store'

async function start(path: string, body?: unknown) {
  const session = await api(path, { method: 'POST', body, auth: false, schema: authSession })
  useAuthStore.getState().setSession(session)
  return session
}

export const loginWithPassword = (input: LoginInput) => start('/api/auth/login', input)
export const register = (input: RegisterInput) => start('/api/auth/register', input)
export const signupWithGoogle = (input: GoogleSignupInput) => start('/api/auth/google/signup', input)
export const loginWithGoogle = (input: GoogleLoginInput) => start('/api/auth/google', input)

export async function updateProfile(input: UpdateProfileInput) {
  const { user } = await api('/api/auth/me', { method: 'PATCH', body: input, schema: z.object({ user: authUser }) })
  useAuthStore.getState().setUser(user)
  return user
}

/** Semua sesi lama dicabut oleh API; jawabannya sesi baru untuk perangkat ini. */
export async function changePassword(input: ChangePasswordInput) {
  const session = await api('/api/auth/password', { method: 'POST', body: input, schema: authSession })
  useAuthStore.getState().setSession(session)
  return session
}

export async function logout() {
  cancelRefresh() // refresh yang sedang berjalan tidak boleh menghidupkan lagi sesi ini
  try {
    await api('/api/auth/logout', { method: 'POST', auth: false })
  } catch {
    /* tetap keluar di sisi klien walau API gagal dijangkau */
  }
  useAuthStore.getState().clear()
}

/**
 * Pulihkan sesi dari cookie refresh bila belum ada di memori (mis. setelah reload).
 * Dipanggil oleh penjaga rute; panggilan bersamaan berbagi satu permintaan.
 */
export async function ensureSession(): Promise<void> {
  if (useAuthStore.getState().user) return
  await refreshSession()
}
