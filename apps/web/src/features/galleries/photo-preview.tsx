import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Heart } from 'lucide-react'
import type { GalleryDetail } from '@memora/shared'
import { useIsMobile } from '@/hooks/use-mobile'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { AuthImage } from './auth-image'

type Photo = GalleryDetail['photos'][number]

/** Foto yang tampil sebelum "Lihat selengkapnya": 5 x 2 di layar lebar, 3 x 3 di HP. */
const LIMIT_WIDE = 10
const LIMIT_PHONE = 9

const label = (p: Photo) => p.name ?? `Foto ${p.position + 1}`

/** Pratinjau foto untuk fotografer: grid thumbnail, penanda foto pilihan klien, dan lightbox. */
export function PhotoPreview({ galleryId, photos, selectedCount }: { galleryId: string; photos: Photo[]; selectedCount: number }) {
  const [onlyPicked, setOnlyPicked] = useState(false)
  const [open, setOpen] = useState<number | null>(null) // indeks di `shown`
  const [expanded, setExpanded] = useState(false)
  const limit = useIsMobile() ? LIMIT_PHONE : LIMIT_WIDE

  const ready = useMemo(() => photos.filter((p) => p.status === 'ready').sort((a, b) => a.position - b.position), [photos])
  const shown = useMemo(() => (onlyPicked ? ready.filter((p) => p.selected) : ready), [ready, onlyPicked])
  // Bila daftar menyusut (filter diganti, atau foto dihapus) saat lightbox terbuka, tutup supaya indeks tidak melenceng.
  useEffect(() => {
    if (open !== null && open >= shown.length) setOpen(null)
  }, [open, shown.length])

  if (ready.length === 0) return null
  const current = open !== null ? shown[open] : undefined
  const go = (d: number) => setOpen((i) => (i === null ? i : Math.min(shown.length - 1, Math.max(0, i + d))))

  return (
    <div className='grid gap-3'>
      {selectedCount > 0 && (
        <div className='flex gap-2' role='group' aria-label='Filter foto'>
          <Button type='button' size='sm' className='rounded-full' variant={onlyPicked ? 'outline' : 'default'} aria-pressed={!onlyPicked} onClick={() => setOnlyPicked(false)}>
            Semua ({ready.length})
          </Button>
          <Button type='button' size='sm' className='rounded-full' variant={onlyPicked ? 'default' : 'outline'} aria-pressed={onlyPicked} onClick={() => setOnlyPicked(true)}>
            <Heart className='size-3.5' /> Dipilih klien ({selectedCount})
          </Button>
        </div>
      )}

      {shown.length === 0 ? (
        <p className='text-sm text-muted-foreground'>Belum ada foto yang dipilih klien.</p>
      ) : (
        <ul className='grid grid-cols-3 gap-1.5 md:grid-cols-5 md:gap-2'>
          {/* Foto di luar batas tidak dipasang sama sekali, jadi gambarnya tidak diunduh. */}
          {(expanded ? shown : shown.slice(0, limit)).map((p, i) => (
            <li key={p.position}>
              <button
                type='button'
                onClick={() => setOpen(i)}
                className='group relative block aspect-square w-full overflow-hidden rounded-lg border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                aria-label={`Perbesar ${label(p)}${p.selected ? ', dipilih klien' : ''}`}
                title={label(p)}
              >
                <AuthImage galleryId={galleryId} n={p.position} size='thumb' alt={label(p)} className='size-full transition-transform duration-200 group-hover:scale-[1.03] motion-reduce:transition-none' />
                {p.selected && (
                  <span className='absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-background/90 shadow'>
                    <Heart className='size-3.5 fill-favorite text-favorite' aria-hidden />
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {shown.length > limit && (
        <Button type='button' variant='outline' className='justify-self-center rounded-full px-5' aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Tampilkan lebih sedikit' : `Lihat selengkapnya (${shown.length - limit})`}
        </Button>
      )}

      <Dialog open={current !== undefined} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          className='max-w-4xl gap-3 p-3 sm:p-4'
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') go(-1)
            if (e.key === 'ArrowRight') go(1)
          }}
        >
          <DialogTitle className='pe-8 text-base'>{current ? label(current) : ''}</DialogTitle>
          <DialogDescription className='flex items-center gap-2 text-sm'>
            {open !== null && `${open + 1} dari ${shown.length}`}
            {current?.selected && (
              <span className='inline-flex items-center gap-1 text-favorite'>
                <Heart className='size-3.5 fill-current' aria-hidden /> Dipilih klien
              </span>
            )}
          </DialogDescription>
          {current && (
            <div className='relative'>
              <AuthImage key={current.position} galleryId={galleryId} n={current.position} size='full' alt={label(current)} fit='contain' eager className='h-[70vh] w-full rounded-md' />
              <Button type='button' variant='secondary' size='icon' className={cn('absolute start-2 top-1/2 -translate-y-1/2', open === 0 && 'invisible')} onClick={() => go(-1)} aria-label='Foto sebelumnya'>
                <ChevronLeft />
              </Button>
              <Button type='button' variant='secondary' size='icon' className={cn('absolute end-2 top-1/2 -translate-y-1/2', open === shown.length - 1 && 'invisible')} onClick={() => go(1)} aria-label='Foto berikutnya'>
                <ChevronRight />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
