import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, CloudOff, Heart, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ClientGalleryView } from '@memora/shared'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { fetchView, imageUrl } from './client-api'
import { Lightbox } from './lightbox'
import { useSelection, viewKey } from './use-selection'

function Centered({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className='grid min-h-svh place-items-center px-6 text-center'>
      <div className='grid max-w-sm gap-2'>
        <h1 className='font-serif text-2xl font-semibold tracking-tight'>{title}</h1>
        {children}
      </div>
    </main>
  )
}

export function ClientGalleryPage({ token }: { token: string }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: viewKey(token),
    queryFn: ({ signal }) => fetchView(token, signal),
    // Selagi foto masih diproses, perbarui berkala supaya foto baru muncul sendiri.
    refetchInterval: (q) => (q.state.data?.status === 'processing' ? 4000 : false),
    retry: (count, e) => !(e instanceof ApiError && [403, 404, 429].includes(e.status)) && count < 2,
  })

  useEffect(() => {
    if (data) document.title = `${data.title} · ${data.studio}`
  }, [data])

  if (isPending) {
    return (
      <main className='mx-auto max-w-6xl p-4' aria-busy='true' aria-label='Memuat galeri'>
        <Skeleton className='mb-6 h-8 w-56' />
        <div className='columns-2 gap-2 sm:columns-3 lg:columns-4'>
          {[4 / 3, 3 / 4, 1, 4 / 3, 3 / 4, 4 / 3, 1, 3 / 4].map((r, i) => (
            <Skeleton key={i} className='mb-2 w-full' style={{ aspectRatio: r }} />
          ))}
        </div>
      </main>
    )
  }
  if (error instanceof ApiError && error.status === 404) {
    return (
      <Centered title='Galeri tidak ditemukan'>
        <p className='text-muted-foreground'>Link ini tidak valid atau sudah tidak aktif. Minta link terbaru ke fotografermu.</p>
      </Centered>
    )
  }
  if (error instanceof ApiError && error.status === 403) {
    // Fotografer menutup akses. Juga berlaku bila ditutup saat klien sedang membuka galeri (simpanan ditolak, lalu data dimuat ulang).
    return (
      <Centered title='Galeri sedang ditutup'>
        <p className='text-muted-foreground'>Akses ke galeri ini ditutup sementara oleh fotografer. Pilihan yang sudah tersimpan tidak hilang. Hubungi fotografermu untuk membukanya lagi.</p>
      </Centered>
    )
  }
  if (error instanceof ApiError && error.status === 429) {
    return (
      <Centered title='Terlalu banyak permintaan'>
        <p className='text-muted-foreground'>Tunggu beberapa menit lalu muat ulang halaman ini.</p>
      </Centered>
    )
  }
  if (error || !data) {
    return (
      <Centered title='Galeri belum bisa dimuat'>
        <p className='text-muted-foreground'>Periksa koneksi internetmu.</p>
        <Button className='mx-auto mt-2' onClick={() => refetch()}>
          Coba lagi
        </Button>
      </Centered>
    )
  }
  return <Gallery token={token} view={data} />
}

function Gallery({ token, view }: { token: string; view: ClientGalleryView }) {
  const notice = useCallback((msg: string) => toast.error(msg), [])
  const { selected, saveState, submitting, toggle, retry, submit } = useSelection(token, view, notice)
  const [onlyPicked, setOnlyPicked] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [justSent, setJustSent] = useState(false)
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const listRef = useRef<HTMLUListElement>(null)

  // Tiap tampilan (semua foto, pilihanmu) mengingat posisi gulirnya sendiri. Null = belum pernah ditinggalkan.
  const scrollY = useRef<{ all: number | null; picked: number | null }>({ all: null, picked: null })

  const toggleOnlyPicked = () => {
    scrollY.current[onlyPicked ? 'picked' : 'all'] = window.scrollY
    setOnlyPicked(!onlyPicked)
  }

  // Juga berlaku saat filter mati sendiri karena pilihan habis. Sebelum layar digambar, jadi tidak berkedip.
  useLayoutEffect(() => {
    const top = scrollY.current[onlyPicked ? 'picked' : 'all']
    if (top !== null) window.scrollTo({ top, behavior: 'instant' })
    // Pertama kali membuka "pilihanmu" dari tengah halaman: mulai dari awal daftar.
    else if (onlyPicked && (listRef.current?.getBoundingClientRect().top ?? 0) < 0) listRef.current?.scrollIntoView({ behavior: 'instant' })
  }, [onlyPicked])
  const shown = useMemo(() => (onlyPicked ? view.photos.filter((p) => selectedSet.has(p.n)) : view.photos), [onlyPicked, view.photos, selectedSet])
  const order = useMemo(() => shown.map((p) => p.n), [shown])

  // Bila "hanya yang dipilih" aktif dan pilihan habis, kembali ke semua foto.
  useEffect(() => {
    if (onlyPicked && selected.length === 0) setOnlyPicked(false)
  }, [onlyPicked, selected.length])
  // Lightbox menutup bila foto yang sedang dibuka hilang dari daftar (mis. dicabut saat filter aktif).
  useEffect(() => {
    if (open !== null && open >= order.length) setOpen(order.length ? order.length - 1 : null)
  }, [open, order.length])

  const press = (n: number) => {
    if (toggle(n) === 'limit') toast.message(`Batas pilihan ${view.maxSelect} foto sudah tercapai. Lepas satu foto untuk memilih yang lain.`)
    setJustSent(false)
  }

  const sent = view.submittedAt !== null
  const dirtyAfterSend = sent && view.changedSinceSubmit
  const atLimit = view.maxSelect !== null && selected.length >= view.maxSelect
  const failed = view.progress.failed

  const sendLabel = !sent ? 'Kirim pilihan' : dirtyAfterSend ? 'Kirim ulang' : 'Terkirim'
  const canSend = selected.length > 0 && (!sent || dirtyAfterSend) && view.status === 'ready'

  const doSubmit = async () => {
    if (await submit()) {
      setJustSent(true)
      toast.success('Pilihanmu sudah dikirim ke fotografer.')
    }
  }

  return (
    <div className={cn('min-h-svh', selected.length > 0 ? 'pb-40' : 'pb-28')}>
      <header className='mx-auto max-w-6xl px-4 pt-6 pb-4'>
        <p className='text-sm text-muted-foreground'>{view.studio}</p>
        <h1 className='font-serif text-3xl font-semibold tracking-tight text-balance'>{view.title}</h1>
        <p className='mt-1 text-sm text-muted-foreground'>
          Ketuk foto untuk memperbesar. Tandai hati pada foto yang ingin diedit
          {view.maxSelect !== null ? ` (maksimal ${view.maxSelect} foto).` : '.'}
        </p>
      </header>

      <div className='mx-auto max-w-6xl px-4'>
        {view.status === 'processing' && (
          <div role='status' className='mb-4 flex items-center gap-2 rounded-lg border bg-muted/50 p-3 text-sm'>
            <Loader2 className='size-4 animate-spin motion-reduce:animate-none' />
            Foto sedang disiapkan ({view.progress.ready} dari {view.progress.total}). Foto baru muncul otomatis.
          </div>
        )}
        {view.status === 'ready' && failed > 0 && (
          <p className='mb-4 rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground'>
            {failed} foto belum bisa ditampilkan. Kabari fotografermu bila ada foto yang kurang.
          </p>
        )}
        {view.status === 'failed' && view.photos.length === 0 && (
          <p className='rounded-lg border p-4 text-sm'>Foto belum bisa ditampilkan. Hubungi fotografermu.</p>
        )}

        <ul ref={listRef} className='scroll-mt-2 columns-2 gap-2 sm:columns-3 lg:columns-4'>
          {shown.map((p, i) => {
            const picked = selectedSet.has(p.n)
            return (
              <li key={p.n} className='relative mb-2 break-inside-avoid'>
                <button
                  type='button'
                  onClick={() => setOpen(i)}
                  className={cn(
                    'block w-full overflow-hidden rounded-md bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none',
                    picked && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                  )}
                  style={p.w && p.h ? { aspectRatio: `${p.w} / ${p.h}` } : { aspectRatio: '3 / 2' }}
                  aria-label={`Perbesar foto ${p.n + 1}`}
                >
                  <img
                    src={imageUrl(token, p.n, 'thumb')}
                    alt={`Foto ${p.n + 1}`}
                    loading='lazy'
                    decoding='async'
                    className='size-full object-cover'
                  />
                </button>
                <button
                  type='button'
                  onClick={() => press(p.n)}
                  aria-pressed={picked}
                  aria-label={picked ? `Batal pilih foto ${p.n + 1}` : `Pilih foto ${p.n + 1}`}
                  className='absolute end-1 bottom-1 grid size-11 place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                >
                  <span className={cn('grid size-8 place-items-center rounded-full shadow ring-1 ring-black/10', picked ? 'bg-white' : 'bg-white/85')}>
                    <Heart className={cn('size-[18px]', picked ? 'fill-red-500 text-red-500' : 'text-neutral-700')} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {view.status === 'ready' && view.photos.length === 0 && <p className='py-16 text-center text-muted-foreground'>Belum ada foto yang bisa ditampilkan.</p>}
      </div>

      <div className='fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80'>
        {selected.length > 0 && (
          // Kanan bawah, tepat di atas bar kirim: terjangkau jempol dan ikut tampil di posisi gulir mana pun.
          <div className='pointer-events-none absolute inset-x-0 bottom-full mx-auto flex max-w-6xl justify-end px-4 pb-3'>
            <Button
              variant='outline'
              aria-pressed={onlyPicked}
              onClick={toggleOnlyPicked}
              className='pointer-events-auto h-12 rounded-full bg-background/95 px-5 shadow-lg backdrop-blur dark:bg-background/95'
            >
              <Heart className={cn(onlyPicked && 'fill-red-500 text-red-500')} />
              {onlyPicked ? 'Tampilkan semua' : 'Pilihanmu'}
            </Button>
          </div>
        )}
        <div className='mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
          <div className='min-w-0 flex-1'>
            <p className={cn('text-sm font-medium tabular-nums', atLimit && 'text-primary')} aria-live='polite'>
              {selected.length}
              {view.maxSelect !== null ? ` / ${view.maxSelect}` : ''} foto dipilih
            </p>
            <p className='truncate text-xs text-muted-foreground' role='status'>
              {saveState === 'saving' && 'Menyimpan…'}
              {saveState === 'error' && (
                <button type='button' onClick={retry} className='inline-flex items-center gap-1 text-destructive underline underline-offset-2'>
                  <CloudOff className='size-3' /> Belum tersimpan. Ketuk untuk coba lagi
                </button>
              )}
              {(saveState === 'saved' || saveState === 'idle') &&
                (justSent
                  ? 'Terkirim ke fotografer'
                  : dirtyAfterSend
                    ? 'Ada perubahan yang belum dikirim'
                    : sent
                      ? 'Pilihanmu sudah terkirim. Kamu masih bisa mengubahnya.'
                      : saveState === 'saved'
                        ? 'Tersimpan otomatis'
                        : 'Pilihan tersimpan otomatis')}
            </p>
          </div>
          <Button onClick={doSubmit} disabled={!canSend || submitting} className='h-11 min-w-32'>
            {submitting ? <Loader2 className='animate-spin' /> : sent && !dirtyAfterSend ? <Check /> : null}
            {sendLabel}
          </Button>
        </div>
      </div>

      {open !== null && order[open] !== undefined && (
        <Lightbox token={token} order={order} index={open} selected={selectedSet} onIndex={setOpen} onClose={() => setOpen(null)} onToggle={press} />
      )}
    </div>
  )
}
