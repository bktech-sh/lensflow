import { type SVGProps } from 'react'
import { cn } from '@/lib/utils'

/** Tanda Memora "Dua Lembar": dua cetakan bertumpuk, lembar depan yang terpilih. Selaras dengan public/favicon.svg. */
export function Logo({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox='0 0 32 32' role='img' aria-label='Memora' className={cn('text-foreground', className)} {...props}>
      <path d='M19 6V3H4v22h5' fill='none' stroke='currentColor' strokeWidth='2' />
      <rect x='11' y='8' width='18' height='23' className='fill-primary' />
    </svg>
  )
}
