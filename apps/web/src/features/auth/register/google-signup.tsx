import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { GoogleSignInButton } from '../sign-in/google-sign-in-button'
import { signupWithGoogle } from '../session'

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

/** Daftar terbuka: persetujuan ketentuan harus dicentang dulu, baru tombol Google muncul. Centang juga berlaku untuk daftar lewat email. */
export function GoogleSignup({ agree, onAgree }: { agree: boolean; onAgree: (v: boolean) => void }) {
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
      <label className='flex cursor-pointer items-start gap-2 text-sm'>
        <input type='checkbox' className='mt-0.5 size-4 accent-primary' checked={agree} onChange={(e) => onAgree(e.target.checked)} />
        <span>
          Saya setuju dengan{' '}
          <a href='/terms' target='_blank' rel='noreferrer' className='font-medium underline underline-offset-4'>
            Ketentuan Layanan
          </a>{' '}
          dan{' '}
          <a href='/privacy' target='_blank' rel='noreferrer' className='font-medium underline underline-offset-4'>
            Kebijakan Privasi
          </a>
          .
        </span>
      </label>
      {agree ? (
        busy ? (
          <Button type='button' variant='outline' disabled>
            <Loader2 className='animate-spin' /> Membuat akun…
          </Button>
        ) : (
          <GoogleSignInButton text='signup_with' onError={setError} onCredential={onCredential} />
        )
      ) : (
        <Button type='button' variant='outline' disabled>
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
