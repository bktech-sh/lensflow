import { toast } from 'sonner'
import { ApiError } from '@/lib/api'

export function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Terjadi kesalahan. Coba lagi.'
}

export function handleServerError(error: unknown) {
  if (import.meta.env.DEV) console.error(error)
  toast.error(messageOf(error))
}
