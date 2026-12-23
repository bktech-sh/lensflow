import { Link } from '@tanstack/react-router'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthLayout } from '../auth-layout'
import { useAuthOptions } from '../options'
import { GoogleSignup } from './google-signup'

export function Register() {
  const { openSignup, loading } = useAuthOptions()
  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>Daftar</CardTitle>
          <CardDescription>
            {loading ? 'Memuat…' : openSignup ? 'Buat akun studio dengan akun Google.' : 'Pendaftaran sedang ditutup. Hubungi admin Memora.'}
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {openSignup && <GoogleSignup />}
          <p className='text-center text-sm text-muted-foreground'>
            Sudah punya akun?{' '}
            <Link to='/sign-in' className='font-medium text-foreground underline underline-offset-4'>
              Masuk
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
