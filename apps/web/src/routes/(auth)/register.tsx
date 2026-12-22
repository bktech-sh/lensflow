import { z } from 'zod'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { Register } from '@/features/auth/register'
import { ensureSession } from '@/features/auth/session'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/(auth)/register')({
  validateSearch: z.object({ code: z.string().max(64).optional().catch(undefined) }),
  beforeLoad: async () => {
    await ensureSession()
    if (useAuthStore.getState().user) throw redirect({ to: '/' })
  },
  component: Register,
})
