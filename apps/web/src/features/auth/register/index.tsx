import { z } from 'zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Loader2, UserPlus } from 'lucide-react'
import { PASSWORD_MAX, PASSWORD_MIN } from '@memora/shared'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/password-input'
import { AuthLayout } from '../auth-layout'
import { useAuthOptions } from '../options'
import { GoogleSignup } from './google-signup'
import { register } from '../session'

const formSchema = z.object({
  code: z.string().trim().min(8, 'Masukkan kode undangan.').max(64, 'Kode terlalu panjang.'),
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(100, 'Maksimal 100 karakter.'),
  studioName: z.string().trim().min(1, 'Nama studio wajib diisi.').max(100, 'Maksimal 100 karakter.'),
  email: z.email({ error: 'Masukkan email yang valid.' }),
  password: z.string().min(PASSWORD_MIN, `Minimal ${PASSWORD_MIN} karakter.`).max(PASSWORD_MAX, `Maksimal ${PASSWORD_MAX} karakter.`),
})
type FormValues = z.infer<typeof formSchema>

export function explainRegister(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return e.message
    if (e.status === 429) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.'
    if (e.status === 403) return 'Kode undangan tidak valid atau sudah tidak berlaku. Minta kode baru ke admin Memora.'
    if (e.status === 409) return 'Email itu sudah terdaftar. Coba masuk, atau pakai email lain.'
  }
  return 'Gagal mendaftar. Coba lagi.'
}

export function Register() {
  const { code } = useSearch({ from: '/(auth)/register' })
  const { openSignup } = useAuthOptions()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { code: code ?? '', name: '', studioName: '', email: '', password: '' },
  })

  async function onSubmit(d: FormValues) {
    setBusy(true)
    setError(null)
    try {
      await register(d)
      await navigate({ to: '/', replace: true })
    } catch (e) {
      setError(explainRegister(e))
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>Daftar</CardTitle>
          <CardDescription>
            {openSignup
              ? 'Buat akun studio dengan akun Google, atau pakai kode undangan untuk daftar dengan email dan kata sandi.'
              : 'Buat akun studio. Pendaftaran butuh kode undangan dari admin Memora.'}
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {openSignup && (
            <>
              <GoogleSignup />
              <div className='relative'>
                <div className='absolute inset-0 flex items-center'>
                  <span className='w-full border-t' />
                </div>
                <div className='relative flex justify-center text-xs uppercase'>
                  <span className='bg-card px-2 text-muted-foreground'>atau pakai kode undangan</span>
                </div>
              </div>
            </>
          )}
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className='grid gap-3' noValidate>
              <FormField
                control={form.control}
                name='code'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kode undangan</FormLabel>
                    <FormControl>
                      <Input autoComplete='off' autoCapitalize='characters' spellCheck={false} placeholder='MEM-XXXX-XXXX-XXXX' {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='name'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nama Anda</FormLabel>
                    <FormControl>
                      <Input autoComplete='name' {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='studioName'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nama studio</FormLabel>
                    <FormControl>
                      <Input autoComplete='organization' {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='email'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type='email' autoComplete='username' placeholder='nama@studio.com' {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='password'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kata sandi</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete='new-password' placeholder={`Minimal ${PASSWORD_MIN} karakter`} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {error && (
                <p role='alert' className='text-sm text-destructive'>
                  {error}
                </p>
              )}
              <Button className='mt-1' disabled={busy}>
                {busy ? <Loader2 className='animate-spin' /> : <UserPlus />}
                Daftar
              </Button>
              <p className='text-center text-sm text-muted-foreground'>
                Sudah punya akun?{' '}
                <Link to='/sign-in' className='font-medium text-foreground underline underline-offset-4'>
                  Masuk
                </Link>
              </p>
            </form>
          </Form>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
