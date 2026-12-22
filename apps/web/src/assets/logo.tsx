import { type SVGProps } from 'react'

/** Tanda sementara Memora: rana kamera di atas persegi plum. Ganti bila identitas visual final sudah ada. */
export function Logo({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox='0 0 32 32' role='img' aria-label='Memora' className={className} {...props}>
      <rect width='32' height='32' rx='8' className='fill-primary' />
      <circle cx='16' cy='16' r='6' fill='none' strokeWidth='2.5' className='stroke-primary-foreground' />
      <circle cx='16' cy='16' r='1.8' className='fill-primary-foreground' />
    </svg>
  )
}
