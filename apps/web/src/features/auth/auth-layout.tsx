import { Logo } from '@/assets/logo'

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className='grid min-h-svh items-center justify-center px-4'>
      <div className='mx-auto flex w-full flex-col justify-center gap-2 py-8'>
        <div className='mb-4 flex items-center justify-center gap-2'>
          <Logo className='size-8' />
          <h1 className='font-serif text-3xl font-semibold tracking-tight'>Memora</h1>
        </div>
        {children}
      </div>
    </div>
  )
}
