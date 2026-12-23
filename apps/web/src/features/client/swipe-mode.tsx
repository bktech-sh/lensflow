import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Check, Loader2, Undo2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { imageUrl } from './client-api'
import { swipeQueue, type Decision } from './swipe-logic'

/** Geser sejauh ini (piksel) dianggap keputusan; kurang dari itu kartu kembali. */
const THRESHOLD = 90
/** Lama kartu terbang keluar sebelum foto berikutnya tampil. Sama dengan `duration-200`. */
const EXIT_MS = 200

interface Props {
  token: string
  photos: number[]
  selected: Set<number>
  maxSelect: number | null
  decisions: Decision[]
  onDecisions: (d: Decision[]) => void
  onToggle: (n: number) => void
  onClose: () => void
  submit: { label: string; disabled: boolean; busy: boolean; run: () => void }
}

export function SwipeMode({ token, photos, selected, maxSelect, decisions, onDecisions, onToggle, onClose, submit }: Props) {
  const queue = swipeQueue(photos, selected, decisions)
  const current = queue[0]
  const full = maxSelect !== null && selected.size >= maxSelect
  const done = full || current === undefined
  // Tinjauan terbuka sendiri saat batas penuh atau foto habis, dan tetap terbuka sampai klien memilih lanjut.
  const [reviewing, setReviewing] = useState(done)
  useEffect(() => {
    if (done) setReviewing(true)
  }, [done])

  const [drag, setDrag] = useState(0)
  const start = useRef<number | null>(null)
  // Arah kartu yang sedang terbang keluar. Selama itu ketukan lain diabaikan.
  const [leaving, setLeaving] = useState<'pick' | 'skip' | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const decide = (picked: boolean) => {
    if (leaving || current === undefined || (full && picked)) return
    const commit = () => {
      onDecisions([...decisions, { n: current, picked }])
      if (picked) onToggle(current)
      setDrag(0)
      setLeaving(null)
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return commit()
    setLeaving(picked ? 'pick' : 'skip')
    timer.current = setTimeout(commit, EXIT_MS)
  }
  const last = decisions[decisions.length - 1]
  const undo = () => {
    if (!last || leaving) return
    onDecisions(decisions.slice(0, -1))
    if (last.picked && selected.has(last.n)) onToggle(last.n)
    setReviewing(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (reviewing || e.repeat) return
    if (e.key === 'ArrowRight') (e.preventDefault(), decide(true))
    else if (e.key === 'ArrowLeft') (e.preventDefault(), decide(false))
    else if (e.key === 'Backspace') (e.preventDefault(), undo())
  }

  // Hanya satu foto berikutnya yang dimuat lebih dulu, supaya kuota klien tidak boros.
  const next = queue[1]
  useEffect(() => {
    if (next !== undefined) new Image().src = imageUrl(token, next, 'full')
  }, [next, token])

  const picked = photos.filter((n) => selected.has(n))

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content onKeyDown={onKeyDown} aria-describedby={undefined} className='fixed inset-0 z-50 flex flex-col bg-background outline-none'>
          <div className='mx-auto flex w-full max-w-lg items-center justify-between gap-2 px-4 py-3'>
            <Dialog.Title className='font-serif text-xl font-semibold'>{reviewing ? 'Pilihanmu' : 'Geser Pilih'}</Dialog.Title>
            <span className='ms-auto text-sm font-medium tabular-nums' aria-live='polite'>
              {selected.size}
              {maxSelect !== null && ` / ${maxSelect}`} dipilih
            </span>
            <Dialog.Close asChild>
              <Button variant='ghost' size='icon' className='size-11 rounded-full' aria-label='Tutup'>
                <X className='size-5' />
              </Button>
            </Dialog.Close>
          </div>

          {reviewing ? (
            <>
              <div className='mx-auto min-h-0 w-full max-w-lg flex-1 overflow-y-auto px-4'>
                <p className='mb-3 text-sm text-muted-foreground'>
                  {full ? 'Batas sudah penuh.' : current === undefined ? 'Semua foto sudah dilihat.' : ''} {picked.length > 0 && 'Ketuk foto untuk melepas.'}
                </p>
                <ul className='grid grid-cols-3 gap-2 p-1'>
                  {picked.map((n) => (
                    <li key={n}>
                      <button
                        type='button'
                        onClick={() => onToggle(n)}
                        aria-label={`Lepas foto ${n + 1}`}
                        className='relative block aspect-square w-full overflow-hidden rounded-md bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                      >
                        <img src={imageUrl(token, n, 'thumb')} alt='' loading='lazy' className='size-full object-cover' />
                        <span className='absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white'>
                          <X className='size-3.5' />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className='mx-auto grid w-full max-w-lg gap-2 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
                <Button className='h-12 rounded-full' disabled={submit.disabled || submit.busy} onClick={submit.run}>
                  {submit.busy && <Loader2 className='animate-spin' />}
                  {submit.label}
                </Button>
                {!done && (
                  <Button variant='outline' className='h-11 rounded-full' onClick={() => setReviewing(false)}>
                    Lanjut pilih
                  </Button>
                )}
                {!full && current === undefined && decisions.some((d) => !d.picked) && (
                  <Button variant='outline' className='h-11 rounded-full' onClick={() => (onDecisions(decisions.filter((d) => d.picked)), setReviewing(false))}>
                    Lihat lagi yang dilewati
                  </Button>
                )}
              </div>
            </>
          ) : (
            current !== undefined && (
              <>
                <div className='relative mx-auto min-h-0 w-full max-w-lg flex-1 overflow-hidden px-4'>
                  <div
                    key={current}
                    className={cn(
                      'relative size-full touch-none overflow-hidden rounded-2xl bg-muted select-none animate-in fade-in zoom-in-95 duration-200 motion-reduce:animate-none',
                      (leaving || drag === 0) && 'transition-[transform,opacity] ease-out motion-reduce:transition-none'
                    )}
                    style={
                      leaving
                        ? { transform: `translateX(${leaving === 'pick' ? 120 : -120}%) rotate(${leaving === 'pick' ? 12 : -12}deg)`, opacity: 0 }
                        : { transform: `translateX(${drag}px) rotate(${drag / 30}deg)` }
                    }
                    onPointerDown={(e) => {
                      start.current = e.clientX
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }}
                    onPointerMove={(e) => start.current !== null && setDrag(e.clientX - start.current)}
                    onPointerUp={(e) => {
                      if (start.current === null) return
                      const dx = e.clientX - start.current
                      start.current = null
                      if (Math.abs(dx) >= THRESHOLD) decide(dx > 0)
                      else setDrag(0)
                    }}
                    onPointerCancel={() => ((start.current = null), setDrag(0))}
                  >
                    {/* Thumbnail tampil dulu (sudah di-cache dari grid), versi besar menimpanya saat selesai dimuat. */}
                    <img src={imageUrl(token, current, 'thumb')} alt='' aria-hidden draggable={false} className='absolute inset-0 size-full object-contain' />
                    <img src={imageUrl(token, current, 'full')} alt={`Foto ${current + 1}`} draggable={false} className='absolute inset-0 size-full object-contain' />
                    {(drag !== 0 || leaving) && (
                      // Cap besar di tengah kartu: jelas terlihat walau dipicu dari tombol.
                      <span
                        aria-hidden
                        className={cn(
                          'absolute inset-0 m-auto grid size-24 place-items-center rounded-full text-white shadow-lg animate-in zoom-in-50 duration-150 motion-reduce:animate-none',
                          (leaving ? leaving === 'pick' : drag > 0) ? 'bg-primary text-primary-foreground' : 'bg-black/70'
                        )}
                        style={{ opacity: leaving ? 1 : Math.min(1, Math.abs(drag) / THRESHOLD) }}
                      >
                        {(leaving ? leaving === 'pick' : drag > 0) ? <Check className='size-12' /> : <X className='size-12' />}
                      </span>
                    )}
                  </div>
                </div>
                <div className='mx-auto flex w-full max-w-lg items-center justify-center gap-5 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]'>
                  <Button variant='outline' className='size-16 rounded-full' onClick={() => decide(false)} aria-label='Lewati foto ini'>
                    <X className='size-7' />
                  </Button>
                  <Button variant='ghost' size='icon' className='size-12 rounded-full' onClick={undo} disabled={!last} aria-label='Batalkan keputusan terakhir'>
                    <Undo2 className='size-5' />
                  </Button>
                  <Button className='size-16 rounded-full' onClick={() => decide(true)} aria-label='Pilih foto ini'>
                    <Check className='size-7' />
                  </Button>
                </div>
                <button type='button' onClick={() => setReviewing(true)} className='mx-auto mb-3 text-sm text-muted-foreground underline underline-offset-2'>
                  Lihat pilihanmu
                </button>
              </>
            )
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
