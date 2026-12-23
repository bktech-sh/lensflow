import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { GoogleSignInButton } from '../sign-in/google-sign-in-button'
import { signupWithGoogle } from '../session'

/** Logo "G" empat warna, di posisi yang sama dengan tombol asli Google. */
const GoogleLogo = () => (
  <svg viewBox='0 0 48 48' aria-hidden='true' className='absolute left-3 size-[18px]'>
    <path fill='#EA4335' d='M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z' />
    <path fill='#4285F4' d='M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z' />
    <path fill='#FBBC05' d='M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z' />
    <path fill='#34A853' d='M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z' />
  </svg>
)

export function explainGoogleSignup(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return e.message
    if (e.status === 429) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.'
    if (e.status === 403) return 'Pendaftaran sedang ditutup. Hubungi admin Memora.'
    if (e.status === 409) return 'Email Google ini sudah terdaftar dengan akun lain. Coba masuk.'
    if (e.status === 401) return 'Login Google gagal diverifikasi. Coba lagi.'
  }
  return 'Gagal mendaftar dengan Google. Coba lagi.'
}

/**
 * Daftar terbuka. Sebelum ketentuan dicentang tampil tombol pengganti yang menyorot centangnya, karena klik pada
 * tombol asli Google (iframe) tidak bisa dicegat. Setelah dicentang baru tombol Google yang asli dipasang.
 */
export function GoogleSignup({ agree, onNeedAgree }: { agree: boolean; onNeedAgree: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  async function onCredential(credential: string, nonce: string) {
    setBusy(true)
    setError(null)
    try {
      await signupWithGoogle({ credential, nonce, acceptTerms: true })
      await navigate({ to: '/', replace: true })
    } catch (e) {
      setError(explainGoogleSignup(e))
      setBusy(false)
    }
  }

  return (
    <div className='grid gap-3'>
      {agree ? (
        busy ? (
          <Button type='button' variant='outline' disabled>
            <Loader2 className='animate-spin' /> Membuat akun…
          </Button>
        ) : (
          <GoogleSignInButton text='signup_with' onError={setError} onCredential={onCredential} />
        )
      ) : (
        <Button type='button' variant='outline' className='relative h-10' onClick={onNeedAgree}>
          <GoogleLogo />
          Daftar dengan Google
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
