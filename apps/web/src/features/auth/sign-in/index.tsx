import { Link, useSearch } from '@tanstack/react-router'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthLayout } from '../auth-layout'
import { useAuthOptions } from '../options'
import { UserAuthForm } from './user-auth-form'

export function SignIn() {
  const { redirect } = useSearch({ from: '/(auth)/sign-in' })
  const { openSignup } = useAuthOptions()
  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>Masuk</CardTitle>
          <CardDescription>
            Masuk ke dashboard studio.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UserAuthForm redirectTo={redirect} />
          <p className='mt-4 text-center text-sm text-muted-foreground'>
            {openSignup ? 'Belum punya akun?' : 'Punya kode undangan?'}{' '}
            <Link to='/register' className='font-medium text-foreground underline underline-offset-4'>
              Daftar
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
