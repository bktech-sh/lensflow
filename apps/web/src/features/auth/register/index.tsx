import { Link } from '@tanstack/react-router'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthLayout } from '../auth-layout'
import { useRef, useState } from 'react'
import { Divider, EmailLinkForm } from '../email-link-form'
import { useAuthOptions } from '../options'
import { GoogleSignup } from './google-signup'

export function Register() {
  const { openSignup, emailAuth, loading } = useAuthOptions()
  const [agree, setAgree] = useState(false)
  const [nudge, setNudge] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  const needAgree = () => {
    setNudge(true)
    box.current?.focus()
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  const guard = () => {
    if (!agree) needAgree()
    return agree
  }
  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>Daftar</CardTitle>
          <CardDescription>
            {loading ? 'Memuat…' : openSignup ? 'Buat akun studio.' : 'Pendaftaran sedang ditutup. Hubungi admin Memora.'}
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {openSignup && (
            <>
              <GoogleSignup agree={agree} onNeedAgree={needAgree} />
              {emailAuth && (
                <>
                  <Divider />
                  <EmailLinkForm action='Kirim link pendaftaran' guard={guard} />
                </>
              )}
            </>
          )}
          <p className='text-center text-sm text-muted-foreground'>
            Sudah punya akun?{' '}
            <Link to='/sign-in' className='font-medium text-foreground underline underline-offset-4'>
              Masuk
            </Link>
          </p>
          {openSignup && (
            <div className='grid gap-2 border-t pt-3'>
            <label className={cn('flex cursor-pointer items-start gap-2 rounded-md border border-transparent p-2 text-sm', nudge && 'border-destructive bg-destructive/10')}>
              <input ref={box} type='checkbox' aria-invalid={nudge} className='mt-0.5 size-4 accent-primary' checked={agree} onChange={(e) => {
                setAgree(e.target.checked)
                setNudge(false)
              }} />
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
              {nudge && (
                <p role='alert' className='px-2 text-sm text-destructive'>
                  Centang persetujuan ini dulu, ya.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
