import { z } from 'zod'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { ensureSession } from '@/features/auth/session'
import { SignIn } from '@/features/auth/sign-in'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/(auth)/sign-in')({
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: async () => {
    await ensureSession()
    if (useAuthStore.getState().user) throw redirect({ to: '/' })
  },
  component: SignIn,
})
