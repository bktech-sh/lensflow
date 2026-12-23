import { useState } from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from '@tanstack/react-router'
import { Loader2, LogIn } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { safeRedirect } from '@/lib/redirect'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/password-input'
import { useAuthOptions } from '../options'
import { loginWithGoogle, loginWithPassword } from '../session'
import { GoogleSignInButton } from './google-sign-in-button'

const formSchema = z.object({
  email: z.email({ error: 'Masukkan email yang valid.' }),
  password: z.string().min(1, 'Masukkan kata sandi.'),
})

/** Halaman masuk hanya untuk akun yang sudah ada. Bila daftar terbuka, orang baru diarahkan ke Daftar, bukan ke admin. */
export function explainSignIn(e: unknown, google: boolean, openSignup = false): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return e.message
    if (e.status === 429) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.'
    if (google && e.status === 403) {
      return openSignup
        ? 'Akun Google ini belum punya akun Memora. Tekan Daftar di bawah untuk membuat akun.'
        : 'Akun Google ini belum terdaftar. Hubungi admin Memora.'
    }
    if (e.status === 401) return google ? 'Login Google gagal diverifikasi. Coba lagi.' : 'Email atau kata sandi salah.'
  }
  return 'Gagal masuk. Coba lagi.'
}

export function UserAuthForm({ redirectTo, className }: { redirectTo?: string; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const { openSignup } = useAuthOptions()
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '' },
  })

  const finish = () => navigate({ to: safeRedirect(redirectTo), replace: true })

  async function run(google: boolean, action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await finish()
    } catch (e) {
      setError(explainSignIn(e, google, openSignup))
      setBusy(false)
    }
  }

  return (
    <div className={cn('grid gap-3', className)}>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit((d) => run(false, () => loginWithPassword(d)))}
          className='grid gap-3'
          noValidate
        >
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
                  <PasswordInput autoComplete='current-password' placeholder='********' {...field} />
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
            {busy ? <Loader2 className='animate-spin' /> : <LogIn />}
            Masuk
          </Button>
        </form>
      </Form>

      <div className='relative my-1'>
        <div className='absolute inset-0 flex items-center'>
          <span className='w-full border-t' />
        </div>
        <div className='relative flex justify-center text-xs uppercase'>
          <span className='bg-card px-2 text-muted-foreground'>atau</span>
        </div>
      </div>

      <GoogleSignInButton
        onError={setError}
        onCredential={(credential, nonce) => run(true, () => loginWithGoogle({ credential, nonce }))}
      />
    </div>
  )
}
