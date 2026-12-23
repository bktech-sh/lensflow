import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { safeRedirect } from '@/lib/redirect'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useAuthOptions } from '../options'
import { loginWithGoogle } from '../session'
import { GoogleSignInButton } from './google-sign-in-button'

/** Halaman masuk hanya untuk akun yang sudah ada. Bila daftar terbuka, orang baru diarahkan ke Daftar, bukan ke admin. */
export function explainSignIn(e: unknown, openSignup = false): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return e.message
    if (e.status === 429) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.'
    if (e.status === 403) {
      return openSignup
        ? 'Akun Google ini belum punya akun Memora. Tekan Daftar di bawah untuk membuat akun.'
        : 'Akun Google ini belum terdaftar. Hubungi admin Memora.'
    }
    if (e.status === 401) return 'Login Google gagal diverifikasi. Coba lagi.'
  }
  return 'Gagal masuk. Coba lagi.'
}

export function UserAuthForm({ redirectTo, className }: { redirectTo?: string; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const { openSignup } = useAuthOptions()

  async function onCredential(credential: string, nonce: string) {
    setBusy(true)
    setError(null)
    try {
      await loginWithGoogle({ credential, nonce })
      await navigate({ to: safeRedirect(redirectTo), replace: true })
    } catch (e) {
      setError(explainSignIn(e, openSignup))
      setBusy(false)
    }
  }

  return (
    <div className={cn('grid gap-3', className)}>
      {/* Tombol Google disembunyikan, bukan dilepas, supaya tidak perlu dimuat ulang bila login gagal. */}
      <div className={cn(busy && 'hidden')}>
        <GoogleSignInButton onError={setError} onCredential={onCredential} />
      </div>
      {busy && (
        <Button type='button' variant='outline' disabled>
          <Loader2 className='animate-spin' /> Memeriksa akun…
        </Button>
      )}
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
    </div>
  )
}
