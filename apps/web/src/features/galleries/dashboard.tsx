import { Link } from '@tanstack/react-router'
import { ArrowRight, Images, MailCheck, Clock, FolderOpen, Plus, type LucideIcon } from 'lucide-react'
import { type GalleryListItem, type StudioUsage } from '@memora/shared'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { AuthImage } from './auth-image'
import { summarize } from './summary'

const dateFmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' })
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

export function Featured({ g, note }: { g: GalleryListItem; note: string }) {
  return (
    <section aria-label='Galeri sorotan' className='relative isolate flex min-h-52 items-end overflow-hidden rounded-xl bg-[#3f1730] p-5 text-white sm:p-7'>
      {g.cover !== null && <Cover g={g} size='full' className='absolute inset-0 -z-20 size-full' />}
      {/* Lapisan gelap supaya teks putih tetap terbaca di atas foto terang sekalipun */}
      <div className='absolute inset-0 -z-10 bg-linear-to-r from-[#2e0f21] via-[#3f1730]/85 to-[#3f1730]/30' />
      <div className='max-w-md'>
        <p className='text-xs tracking-widest text-white/75 uppercase'>{note}</p>
        <h3 className='mt-2 font-serif text-3xl leading-tight font-semibold text-balance sm:text-4xl'>{g.title}</h3>
        <p className='mt-1 text-sm text-white/80'>
          {g.ready} foto · dibuat {dateFmt.format(new Date(g.createdAt))}
        </p>
        <Button asChild variant='outline' className='mt-4 rounded-full border-white/60 bg-transparent text-white hover:bg-white/15 hover:text-white dark:bg-transparent'>
          <Link to='/galleries/$id' params={{ id: g.id }}>
            Buka galeri <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  )
}

function Stat({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: number; hint: string }) {
  return (
    <div className={cn(panel, 'flex items-center gap-3 px-3 py-2.5')} title={hint}>
      <Icon className='size-4 shrink-0 text-primary' aria-hidden />
      <span className='min-w-0 flex-1 truncate text-sm text-muted-foreground'>{label}</span>
      <span className='font-serif text-2xl leading-none font-semibold tabular-nums lining-nums'>{value.toLocaleString('id-ID')}</span>
    </div>
  )
}

export function Stats({ list }: { list: GalleryListItem[] }) {
  const s = summarize(list)
  return (
    <div className='grid grid-cols-2 gap-3 @3xl/content:grid-cols-4'>
      <Stat icon={FolderOpen} label='Galeri' value={s.galleries} hint='total dibuat' />
      <Stat icon={Images} label='Foto' value={s.photos} hint='siap dilihat klien' />
      <Stat icon={MailCheck} label='Sudah pilih' value={s.received} hint='galeri sudah dikirim' />
      <Stat icon={Clock} label='Menunggu' value={s.waiting} hint='belum dikirim' />
    </div>
  )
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

export function RecentCards({ list }: { list: GalleryListItem[] }) {
  return (
    <ul className='grid grid-cols-2 gap-3 @3xl/content:grid-cols-4'>
      {list.slice(0, 4).map((g) => (
        <li key={g.id}>
          <Link to='/galleries/$id' params={{ id: g.id }} className='group block rounded-xl focus-visible:ring-2 focus-visible:ring-ring'>
            <div className='aspect-[4/3] overflow-hidden rounded-xl'>
              <Cover g={g} className='size-full' />
            </div>
            <p className='mt-2 truncate text-sm font-medium group-hover:underline'>{g.title}</p>
            <p className='text-xs text-muted-foreground'>
              {g.ready} foto · {dateFmt.format(new Date(g.createdAt))}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function NewGalleryButton() {
  return (
    <Button asChild size='lg' className='h-12 w-full rounded-xl'>
      <Link to='/galleries/new'>
        <Plus /> Galeri baru
      </Link>
    </Button>
  )
}
