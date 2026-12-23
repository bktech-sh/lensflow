import { createFileRoute, redirect } from '@tanstack/react-router'
import { Register } from '@/features/auth/register'
import { ensureSession } from '@/features/auth/session'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/(auth)/register')({
  beforeLoad: async () => {
    await ensureSession()
    if (useAuthStore.getState().user) throw redirect({ to: '/' })
  },
  component: Register,
})
