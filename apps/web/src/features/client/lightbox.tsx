import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Heart, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { imageUrl } from './client-api'
import { useText } from './i18n'

interface Props {
  token: string
  /** Nomor foto yang sedang ditampilkan, dalam urutan `order`. */
  order: number[]
  index: number
  selected: Set<number>
  onIndex: (i: number) => void
  onClose: () => void
  onToggle: (n: number) => void
}

export function Lightbox({ token, order, index, selected, onIndex, onClose, onToggle }: Props) {
  const t = useText()
  const n = order[index]!
  const closeRef = useRef<HTMLButtonElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const picked = selected.has(n)

  const go = (d: number) => {
    const next = index + d
    if (next >= 0 && next < order.length) onIndex(next)
  }

  useEffect(() => setLoaded(false), [n])

  // Fokus ke tombol tutup saat dibuka, kembalikan fokus ke pemicu saat ditutup, dan kunci scroll halaman.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
      trigger?.focus?.()
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'Tab') {
        // jebakan fokus sederhana: hanya tombol di dalam dialog
        const items = document.querySelectorAll<HTMLElement>('[data-lightbox] button:not([disabled])')
        const first = items[0], last = items[items.length - 1]
        if (!first || !last) return
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Muat foto tetangga lebih dulu supaya pindah foto terasa instan.
  useEffect(() => {
    for (const d of [-1, 1]) {
      const m = order[index + d]
      if (m !== undefined) new Image().src = imageUrl(token, m, 'full')
    }
  }, [index, order, token])

  return (
    <div
      data-lightbox
      role='dialog'
      aria-modal='true'
      aria-label={t.photo(n + 1)}
      className='fixed inset-0 z-50 flex flex-col bg-black/95 text-white'
      onTouchStart={(e) => {
        const p = e.touches[0]
        touch.current = p ? { x: p.clientX, y: p.clientY } : null
      }}
      onTouchEnd={(e) => {
        const start = touch.current
        const p = e.changedTouches[0]
        touch.current = null
        if (!start || !p) return
        const dx = p.clientX - start.x, dy = p.clientY - start.y
        if (Math.abs(dx) > 50 && Math.abs(dy) < 80) go(dx < 0 ? 1 : -1)
      }}
    >
      <div className='flex items-center justify-between gap-2 p-3'>
        <span className='text-sm tabular-nums text-white/80' aria-live='polite'>
          {index + 1} / {order.length}
        </span>
        <button
          ref={closeRef}
          type='button'
          onClick={onClose}
          className='grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none'
          aria-label={t.close}
        >
          <X className='size-5' />
        </button>
      </div>

      <div className='relative flex min-h-0 flex-1 items-center justify-center px-2'>
        {/* Thumbnail tampil dulu (sudah di-cache dari grid), versi besar menggantikannya saat selesai dimuat. */}
        <img src={imageUrl(token, n, 'thumb')} alt='' aria-hidden className='absolute max-h-full max-w-full object-contain blur-sm' />
        <img
          key={n}
          src={imageUrl(token, n, 'full')}
          alt={t.photo(n + 1)}
          onLoad={() => setLoaded(true)}
          className={cn('relative max-h-full max-w-full object-contain transition-opacity duration-200 motion-reduce:transition-none', loaded ? 'opacity-100' : 'opacity-0')}
          draggable={false}
        />
        <button
          type='button'
          onClick={() => go(-1)}
          disabled={index === 0}
          aria-label={t.previous}
          className='absolute start-2 hidden size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:grid'
        >
          <ChevronLeft className='size-6' />
        </button>
        <button
          type='button'
          onClick={() => go(1)}
          disabled={index === order.length - 1}
          aria-label={t.next}
          className='absolute end-2 hidden size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:grid'
        >
          <ChevronRight className='size-6' />
        </button>
      </div>

      <div className='flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'>
        <button
          type='button'
          onClick={() => onToggle(n)}
          aria-pressed={picked}
          className={cn(
            'inline-flex h-12 min-w-44 items-center justify-center gap-2 rounded-full px-6 text-sm font-medium focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
            picked ? 'bg-white text-black' : 'bg-white/15 text-white hover:bg-white/25'
          )}
        >
          <Heart className={cn('size-5', picked && 'fill-favorite text-favorite')} />
          {picked ? t.selected : t.pickThis}
        </button>
      </div>
    </div>
  )
}
