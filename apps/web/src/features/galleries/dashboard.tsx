import { Link } from '@tanstack/react-router'
import { Images, Plus } from 'lucide-react'
import { type StudioUsage } from '@memora/shared'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { AuthImage } from './auth-image'

export const panel = 'rounded-xl border bg-card'

/** Sampul galeri; bidang polos bila belum ada foto siap. */
export function Cover({ g, className, size = 'thumb' }: { g: { id: string; cover: number | null }; className?: string; size?: 'thumb' | 'full' }) {
  if (g.cover === null) {
    return (
      <div className={cn('grid place-items-center bg-muted text-muted-foreground', className)}>
        <Images className='size-1/4 max-w-6' aria-hidden />
      </div>
    )
  }
  return <AuthImage galleryId={g.id} n={g.cover} size={size} alt='' className={className} />
}

function Meter({ label, used, max }: { label: string; used: number; max: number | null }) {
  return (
    <div className='flex justify-between text-sm'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='font-medium tabular-nums'>
        {used.toLocaleString('id-ID')} {max === null ? '' : `/ ${max.toLocaleString('id-ID')}`}
      </dd>
    </div>
  )
}

export function Quota({ usage }: { usage: StudioUsage }) {
  const max = usage.limits.maxPhotos
  const pct = max ? Math.min(100, Math.round((usage.used.photos / max) * 100)) : null
  return (
    <section className={cn(panel, 'p-4')} aria-labelledby='quota-title'>
      <div className='flex items-baseline justify-between gap-2'>
        <h3 id='quota-title' className='font-serif text-lg font-semibold'>Pemakaian</h3>
        <span className='text-xs text-muted-foreground'>Paket {usage.planName}</span>
      </div>
      {pct !== null && (
        <div
          className='mx-auto my-4 grid size-32 place-items-center rounded-full'
          style={{ background: `conic-gradient(var(--primary) ${pct}%, var(--muted) 0)` }}
          role='img'
          aria-label={`${pct}% kuota foto terpakai`}
        >
          <div className='grid size-24 place-items-center rounded-full bg-card text-center'>
            <p>
              <span className='block text-xl font-semibold tabular-nums'>{pct}%</span>
              <span className='text-xs text-muted-foreground'>foto</span>
            </p>
          </div>
        </div>
      )}
      <dl className='mt-3 grid gap-1'>
        <Meter label='Foto' used={usage.used.photos} max={max} />
        <Meter label='Galeri' used={usage.used.galleries} max={usage.limits.maxGalleries} />
      </dl>
    </section>
  )
}

export function NewGalleryButton() {
  return (
    <Button asChild className='rounded-full px-5'>
      <Link to='/galleries/new'>
        <Plus /> Galeri baru
      </Link>
    </Button>
  )
}
