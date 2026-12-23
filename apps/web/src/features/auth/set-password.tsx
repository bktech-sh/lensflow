import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { PASSWORD_MIN } from '@memora/shared'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthLayout } from './auth-layout'
import { explainEmail } from './email-errors'
import { completeEmailLink } from './session'

/** Isi token link: jenisnya menentukan apakah nama dan persetujuan perlu ditanyakan. Keabsahannya diperiksa server. */
function readLink() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token')
  if (!token) return null
  try {
    const body = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { kind?: string }
    return { token, isNew: body.kind === 'new' }
  } catch {
    return null
  }
}

export function SetPassword() {
  const [link] = useState(readLink)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!link) return
    setBusy(true)
    setError(null)
    try {
      await completeEmailLink({ token: link.token, password, ...(link.isNew ? { name, acceptTerms: true as const } : {}) })
      await navigate({ to: '/', replace: true })
    } catch (err) {
      setError(explainEmail(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>{link?.isNew ? 'Selesaikan pendaftaran' : 'Kata sandi baru'}</CardTitle>
          <CardDescription>{link ? `Minimal ${PASSWORD_MIN} karakter.` : 'Link tidak lengkap. Buka lagi dari email.'}</CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {link && (
            <form onSubmit={submit} className='grid gap-3'>
              {link.isNew && (
                <div className='grid gap-1.5'>
                  <Label htmlFor='name'>Nama kamu</Label>
                  <Input id='name' autoComplete='name' required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              )}
              <div className='grid gap-1.5'>
                <Label htmlFor='password'>Kata sandi</Label>
                <Input id='password' type='password' autoComplete='new-password' required minLength={PASSWORD_MIN} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {link.isNew && (
                <label className='flex cursor-pointer items-start gap-2 text-sm'>
                  <input type='checkbox' required className='mt-0.5 size-4 accent-primary' checked={agree} onChange={(e) => setAgree(e.target.checked)} />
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
              )}
              <Button type='submit' disabled={busy}>
                {busy && <Loader2 className='animate-spin' />} {link.isNew ? 'Buat akun' : 'Simpan dan masuk'}
              </Button>
              {error && (
                <p role='alert' className='text-sm text-destructive'>
                  {error}
                </p>
              )}
            </form>
          )}
          <Link to='/forgot-password' className='text-center text-sm underline underline-offset-4'>
            Minta link baru
          </Link>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
