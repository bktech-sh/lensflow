import { useEffect, useRef, useState } from 'react'
import { loadGoogle, newNonce } from '@/lib/google'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID

interface Props {
  /** Teks tombol Google. Bawaan "Lanjutkan dengan Google"; "signup_with" untuk halaman daftar. */
  text?: 'continue_with' | 'signup_with'
  onCredential: (credential: string, nonce: string) => void
  onError: (message: string) => void
}

export function GoogleSignInButton({ onCredential, onError, text = 'continue_with' }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  // callback terbaru tanpa menginisialisasi ulang Google tiap render
  const handlers = useRef({ onCredential, onError })
  handlers.current = { onCredential, onError }

  useEffect(() => {
    if (!CLIENT_ID || !box.current) return
    const el = box.current
    let cancelled = false
    loadGoogle()
      .then(() => {
        if (cancelled || !window.google) return
        const nonce = newNonce()
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          nonce,
          auto_select: false,
          ux_mode: 'popup',
          callback: (r) => handlers.current.onCredential(r.credential, nonce),
        })
        window.google.accounts.id.renderButton(el, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text,
          shape: 'rectangular',
          logo_alignment: 'left',
          locale: 'id',
          width: Math.min(400, Math.max(200, el.clientWidth)),
        })
        setReady(true)
      })
      .catch(() => handlers.current.onError('Tombol Google tidak bisa dimuat. Periksa koneksi, lalu muat ulang halaman.'))
    return () => {
      cancelled = true
      window.google?.accounts.id.cancel()
    }
  }, [])

  if (!CLIENT_ID) {
    return (
      <p className='rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground'>
        Login Google nonaktif: <code>VITE_GOOGLE_CLIENT_ID</code> belum diisi.
      </p>
    )
  }
  return (
    <div className='flex min-h-10 justify-center' aria-busy={!ready}>
      <div ref={box} className='w-full' />
    </div>
  )
}
