import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { safeRedirect } from '@/lib/redirect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { explainEmail } from '../email-errors'
import { useAuthOptions } from '../options'
import { loginWithPassword } from '../session'

export function PasswordForm({ redirectTo }: { redirectTo?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const { emailAuth } = useAuthOptions()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await loginWithPassword({ email, password })
      await navigate({ to: safeRedirect(redirectTo), replace: true })
    } catch (err) {
      setError(explainEmail(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className='grid gap-3'>
      <div className='grid gap-1.5'>
        <Label htmlFor='email'>Email</Label>
        <Input id='email' type='email' autoComplete='username' required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className='grid gap-1.5'>
        <div className='flex items-baseline justify-between'>
          <Label htmlFor='password'>Kata sandi</Label>
          {emailAuth && (
            <Link to='/forgot-password' className='text-sm text-muted-foreground underline underline-offset-4'>
              Lupa sandi?
            </Link>
          )}
        </div>
        <Input id='password' type='password' autoComplete='current-password' required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <Button type='submit' disabled={busy}>
        {busy && <Loader2 className='animate-spin' />} Masuk
      </Button>
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
    </form>
  )
}
