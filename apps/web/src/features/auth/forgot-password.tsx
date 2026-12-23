import { Link } from '@tanstack/react-router'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthLayout } from './auth-layout'
import { EmailLinkForm } from './email-link-form'

export function ForgotPassword() {
  return (
    <AuthLayout>
      <Card className='mx-auto w-full max-w-sm gap-4'>
        <CardHeader>
          <CardTitle className='text-lg tracking-tight'>Atur kata sandi</CardTitle>
          <CardDescription>Kami kirim link ke email akunmu.</CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          <EmailLinkForm action='Kirim link' />
          <Link to='/sign-in' className='text-center text-sm underline underline-offset-4'>
            Kembali ke Masuk
          </Link>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
