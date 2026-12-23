import { Logo } from '@/assets/logo'
import { AuthArt } from './auth-art'

/** Desktop: form di kiri, panel merek di kanan. HP: hanya form, supaya tombol masuk tidak terdorong ke bawah. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className='grid min-h-svh lg:grid-cols-[minmax(26rem,5fr)_7fr]'>
      <main className='flex flex-col justify-center gap-2 px-4 py-8 lg:bg-card [&_[data-slot=card]]:lg:border-0 [&_[data-slot=card]]:lg:shadow-none'>
        <div className='mb-4 flex items-center justify-center gap-2'>
          <Logo className='size-8' />
          <h1 className='font-serif text-3xl font-semibold tracking-tight'>Memora</h1>
        </div>
        {children}
      </main>

      {/* Warna panel sama di mode terang dan gelap: ini bidang merek, teks putih di atasnya selalu kontras. */}
      <aside className='sticky top-0 hidden h-svh overflow-hidden bg-linear-to-br from-[#8a3a68] to-[#3f1730] text-white lg:flex lg:flex-col lg:items-center lg:justify-center lg:gap-8 lg:px-16'>
        <svg viewBox='0 0 100 800' preserveAspectRatio='none' className='absolute inset-y-0 -left-1 h-full w-20' aria-hidden focusable='false'>
          <path d='M0 0H62C30 150 92 250 70 400S24 640 74 800H0Z' className='fill-card opacity-20' />
          <path d='M0 0H42C12 150 70 260 48 400S8 650 46 800H0Z' className='fill-card' />
        </svg>
        <div className='relative max-w-md text-center'>
          <p className='font-serif text-4xl leading-tight font-semibold text-balance'>Klien memilih dengan tenang. Anda tinggal mengedit.</p>
          <p className='mt-3 text-white/80'>Kirim satu link, terima daftar foto pilihan klien. File asli tetap di Drive Anda.</p>
        </div>
        <AuthArt className='relative w-full max-w-lg' />
      </aside>
    </div>
  )
}
