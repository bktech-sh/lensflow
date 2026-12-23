import { Link, useSearch } from '@tanstack/react-router'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthLayout } from '../auth-layout'
import { Divider } from '../email-link-form'
import { PasswordForm } from './password-form'
import { UserAuthForm } from './user-auth-form'

export function SignIn() {
  const { redirect } = useSearch({ from: '/(auth)/sign-in' })
  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>Masuk</CardTitle>
          <CardDescription>Masuk ke dashboard studio.</CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          <PasswordForm redirectTo={redirect} />
          <Divider />
          <UserAuthForm redirectTo={redirect} />
          <p className='text-center text-sm text-muted-foreground'>
            Belum punya akun?{' '}
            <Link to='/register' className='font-medium text-foreground underline underline-offset-4'>
              Daftar
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
