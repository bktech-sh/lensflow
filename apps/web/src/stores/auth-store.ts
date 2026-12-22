import { create } from 'zustand'
import type { AuthSession, AuthUser } from '@lensaflow/shared'

/**
 * Sesi hanya hidup di memori. Access token tidak ditulis ke localStorage atau cookie yang bisa dibaca JS:
 * setelah reload, sesi dipulihkan lewat cookie refresh httpOnly milik API (lihat features/auth/session.ts).
 */
interface AuthState {
  user: AuthUser | null
  accessToken: string
  setSession: (session: AuthSession) => void
  /** Memperbarui data pengguna tanpa mengganti access token (mis. setelah ubah profil). */
  setUser: (user: AuthUser) => void
  clear: () => void
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  accessToken: '',
  setSession: ({ user, accessToken }) => set({ user, accessToken }),
  setUser: (user) => set({ user }),
  clear: () => set({ user: null, accessToken: '' }),
}))
