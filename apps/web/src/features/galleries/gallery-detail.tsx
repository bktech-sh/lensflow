import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Check, Copy, ExternalLink, Loader2, RotateCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { galleryDetail, type GalleryDetail } from '@memora/shared'
import { api, ApiError } from '@/lib/api'
import { DRIVE_SCOPES } from '@/lib/drive'
import { pickerConfig, loadGoogle, requestDriveToken } from '@/lib/google'
import { messageOf } from '@/lib/handle-server-error'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Cover, panel } from './dashboard'
import { PhotoPreview } from './photo-preview'
import { WhatsappIcon } from '@/assets/whatsapp-icon'
import { ClientSelect } from '@/features/clients/client-select'
import { clientUrl, selectedFileNames, selectionStatus, whatsappUrl } from './share'

const STATUS = {
  processing: { label: 'Diproses', className: 'bg-warning/15 text-warning' },
  ready: { label: 'Siap', className: 'bg-success/15 text-success' },
  failed: { label: 'Gagal', className: 'bg-destructive/15 text-destructive' },
} as const

async function copy(text: string, ok: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(ok)
    return true
  } catch {
    toast.error('Tidak bisa menyalin. Salin manual dari daftarnya.')
    return false
  }
}

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type='button'
      variant='outline'
      size='sm'
      onClick={async () => {
        if (await copy(text, done)) {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
      {label}
    </Button>
  )
}

/** Mis. "23 Des 2026, 14.05", dalam zona waktu perangkat. */
const waktu = (iso: string) => new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

export function GalleryDetailPage({ id }: { id: string }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['gallery', id],
    queryFn: () => api(`/api/galleries/${encodeURIComponent(id)}`, { schema: galleryDetail }),
    // Selagi foto diproses, perbarui berkala. Setelah itu cukup saat jendela dibuka lagi.
    refetchInterval: (q) => (q.state.data?.status === 'processing' ? 3000 : false),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  })

  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-2'>
          <ThemeSwitch />
        </div>
      </Header>
      <Main>
        <Link to='/' className='mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground'>
          <ArrowLeft className='size-4' /> Semua galeri
        </Link>

        {isPending && (
          <div className='grid gap-4' aria-busy>
            <Skeleton className='h-52 w-full rounded-xl' />
            <Skeleton className='h-24 w-full' />
            <Skeleton className='h-48 w-full' />
          </div>
        )}
        {error instanceof ApiError && error.status === 404 && (
          <Card className='max-w-xl'>
            <CardContent className='py-8 text-center'>
              <p className='font-medium'>Galeri tidak ditemukan</p>
              <p className='text-sm text-muted-foreground'>Galeri ini tidak ada, atau bukan milik studiomu.</p>
            </CardContent>
          </Card>
        )}
        {error && !(error instanceof ApiError && error.status === 404) && (
          <Card className='max-w-xl'>
            <CardContent className='grid gap-3 py-6 text-center'>
              <p className='font-medium'>Galeri belum bisa dimuat</p>
              <p className='text-sm text-muted-foreground'>{messageOf(error)}</p>
              <Button variant='outline' className='mx-auto' onClick={() => refetch()}>
                Coba lagi
              </Button>
            </CardContent>
          </Card>
        )}
        {data && <Detail g={data} />}
      </Main>
    </>
  )
}

function Detail({ g }: { g: GalleryDetail }) {
  const qc = useQueryClient()
  const link = clientUrl(window.location.origin, g.clientToken)
  const picked = g.photos.filter((p) => p.selected)
  const names = selectedFileNames(g.photos)
  const failed = g.photos.filter((p) => p.status === 'failed')
  const cfg = pickerConfig()

  // Galeri dari link folder dicoba ulang oleh server sendiri, tanpa izin Google.
  const fromLink = g.source === 'link'
  const retry = useMutation({
    mutationFn: async () => {
      if (fromLink) return void (await api(`/api/galleries/${encodeURIComponent(g.id)}/retry`, { method: 'POST', body: {} }))
      if (!cfg) throw new Error('Google belum disiapkan.')
      await loadGoogle()
      const token = await requestDriveToken(cfg.clientId, DRIVE_SCOPES)
      await api(`/api/galleries/${encodeURIComponent(g.id)}/retry`, { method: 'POST', body: { driveAccessToken: token } })
    },
    onSuccess: async () => {
      toast.success('Mencoba ulang foto yang gagal.')
      await qc.invalidateQueries({ queryKey: ['gallery', g.id] })
      await qc.invalidateQueries({ queryKey: ['galleries'] })
      await qc.invalidateQueries({ queryKey: ['usage'] })
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Izin Google tidak diberikan.'),
  })

  const access = useMutation({
    mutationFn: (closed: boolean) => api(`/api/galleries/${encodeURIComponent(g.id)}/access`, { method: 'PATCH', body: { closed } }),
    onSuccess: async (_d, closed) => {
      toast.success(closed ? 'Akses klien ditutup.' : 'Akses klien dibuka.')
      await qc.invalidateQueries({ queryKey: ['gallery', g.id] })
      await qc.invalidateQueries({ queryKey: ['galleries'] })
      await qc.invalidateQueries({ queryKey: ['usage'] })
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const assign = useMutation({
    mutationFn: (clientId: string | null) => api(`/api/galleries/${encodeURIComponent(g.id)}/client`, { method: 'PATCH', body: { clientId } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['gallery', g.id] })
      await qc.invalidateQueries({ queryKey: ['clients'] })
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const navigate = useNavigate()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const remove = useMutation({
    mutationFn: () => api(`/api/galleries/${encodeURIComponent(g.id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Galeri dihapus.')
      // Pindah dulu, baru buang cache: detail yang masih terpasang tidak boleh memuat ulang galeri yang sudah hilang.
      await navigate({ to: '/' })
      qc.removeQueries({ queryKey: ['gallery', g.id] })
      await qc.invalidateQueries({ queryKey: ['galleries'] })
      await qc.invalidateQueries({ queryKey: ['usage'] })
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const cover = g.photos.filter((p) => p.status === 'ready').sort((a, b) => a.position - b.position)[0]?.position ?? null
  const facts: Array<[string, string]> = [
    ['Foto siap', `${g.progress.ready}/${g.progress.total}`],
    ['Dipilih klien', String(picked.length)],
    ['Batas pilihan', g.maxSelect === null ? 'Bebas' : String(g.maxSelect)],
    ['Akses klien', g.accessClosed ? 'Ditutup' : 'Terbuka'],
  ]

  const pct = g.progress.total ? Math.round(((g.progress.ready + g.progress.failed) / g.progress.total) * 100) : 0

  return (
    <div className='grid gap-6'>
      <section className='relative isolate flex min-h-52 items-end overflow-hidden rounded-xl bg-brand-800 p-5 text-white sm:p-7'>
        {cover !== null && <Cover g={{ id: g.id, cover }} size='full' className='absolute inset-0 -z-20 size-full' />}
        <div className='absolute inset-0 -z-10 bg-linear-to-r from-brand-900 via-brand-800/85 to-brand-800/30' />
        <div className='flex w-full flex-wrap items-end justify-between gap-4'>
          <div className='min-w-0'>
            <Badge variant='outline' className='border-white/50 text-white'>
              {STATUS[g.status].label}
            </Badge>
            <h2 className='mt-2 font-serif text-3xl leading-tight font-semibold text-balance break-words sm:text-4xl'>{g.title}</h2>
          </div>
          <Button asChild variant='outline' className='rounded-full border-white/60 bg-transparent text-white hover:bg-white/15 hover:text-white dark:bg-transparent'>
            <a href={link} target='_blank' rel='noopener noreferrer'>
              <ExternalLink /> Lihat sebagai klien
            </a>
          </Button>
        </div>
      </section>

      <dl className='grid grid-cols-2 gap-3 @3xl/content:grid-cols-4'>
        {facts.map(([label, value]) => (
          <div key={label} className={cn(panel, 'p-4')}>
            <dt className='text-sm text-muted-foreground'>{label}</dt>
            <dd className='font-serif text-3xl font-semibold tabular-nums lining-nums'>{value}</dd>
          </div>
        ))}
      </dl>

      {g.status === 'processing' && (
        <div role='status' className='grid gap-2 rounded-lg border bg-muted/40 p-4 text-sm'>
          <div className='flex items-center gap-2'>
            <Loader2 className='size-4 animate-spin motion-reduce:animate-none' />
            Foto sedang disiapkan: {g.progress.ready} dari {g.progress.total} selesai.
          </div>
          <div className='h-1.5 overflow-hidden rounded-full bg-muted' aria-hidden>
            <div className='h-full bg-primary transition-[width] duration-500' style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {g.status === 'failed' && g.error && <p className='rounded-lg border border-destructive/40 p-4 text-sm text-destructive'>{g.error}</p>}

      {/* Sempit: link dan pilihan dulu, hapus paling bawah. Lebar: keduanya pindah ke kolom kanan. */}
      <div className='grid grid-cols-1 items-start gap-6 @4xl/content:grid-cols-[minmax(0,1fr)_22rem] @4xl/content:grid-rows-[auto_1fr]'>
        <div className='grid min-w-0 grid-cols-1 gap-4 @4xl/content:col-start-2 @4xl/content:row-start-1'>
      <section className={cn(panel, 'grid gap-3 p-4')}>
          <h3 className='font-serif text-xl font-semibold'>Link untuk klien</h3>
          <ClientSelect value={g.client?.id ?? null} onChange={(v) => assign.mutate(v)} disabled={assign.isPending} />
          <div className='flex items-center justify-between gap-4 rounded-md border p-3'>
            <div>
              <label htmlFor='access' className='text-sm font-medium'>
                Akses klien {g.accessClosed ? 'ditutup' : 'terbuka'}
              </label>
              <p className='text-sm text-muted-foreground'>
                {g.accessClosed
                  ? 'Klien tidak bisa membuka galeri.'
                  : 'Tutup bila belum lunas.'}
              </p>
            </div>
            <Switch id='access' checked={!g.accessClosed} disabled={access.isPending} onCheckedChange={(open) => access.mutate(!open)} aria-label='Akses klien terbuka' />
          </div>
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label='Link untuk klien' />
          <div className='flex flex-wrap gap-2'>
            <CopyButton text={link} label='Salin link' done='Link disalin' />
            <Button asChild variant='outline' size='sm'>
              <a href={whatsappUrl(g.title, link, g.client?.whatsapp)} target='_blank' rel='noopener noreferrer'>
                <WhatsappIcon className='text-[#128C7E] dark:text-[#25D366]' /> {g.client ? `Kirim ke ${g.client.name}` : 'Kirim'}
              </a>
            </Button>
          </div>
      </section>

      <section className={cn(panel, 'grid gap-4 p-4')}>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='font-serif text-xl font-semibold'>Pilihan klien</h3>
            <Badge role='status' className={selectionStatus(g, picked.length).className}>
              {selectionStatus(g, picked.length).label}
            </Badge>
          </div>

          <div className='grid gap-2'>
            <p className='text-sm text-muted-foreground tabular-nums'>
              <span className='font-serif text-3xl font-semibold text-foreground lining-nums'>{picked.length}</span>
              {g.maxSelect !== null ? ` / ${g.maxSelect}` : ''} foto dipilih
            </p>
            {g.maxSelect !== null && (
              <div className='h-1.5 overflow-hidden rounded-full bg-muted' aria-hidden>
                <div className='h-full rounded-full bg-primary' style={{ width: `${Math.min(100, (picked.length / g.maxSelect) * 100)}%` }} />
              </div>
            )}
          </div>

          {(g.submittedAt || g.selectionUpdatedAt) && (
            <dl className='grid grid-cols-2 divide-x rounded-lg border text-sm tabular-nums'>
              {[
                { label: 'Terakhir dikirim', iso: g.submittedAt },
                { label: 'Terakhir diubah', iso: g.selectionUpdatedAt },
              ].map(({ label, iso }) => (
                <div key={label} className='px-3 py-2'>
                  <dt className='text-xs text-muted-foreground'>{label}</dt>
                  <dd className='font-medium'>{iso ? waktu(iso) : '-'}</dd>
                </div>
              ))}
            </dl>
          )}

          {picked.length > 0 && (
            <div className='overflow-hidden rounded-lg border'>
              <div className='flex items-center justify-between gap-2 border-b bg-muted/50 py-1.5 ps-3 pe-1.5'>
                <span className='text-sm font-medium'>Nama file</span>
                <CopyButton text={names} label='Salin semua' done={`${picked.length} nama file disalin`} />
              </div>
              <ol className='max-h-56 divide-y overflow-y-auto font-mono text-sm' tabIndex={0} aria-label='Nama file yang dipilih klien'>
                {names.split('\n').map((name, i) => (
                  <li key={`${i}-${name}`} className='flex gap-3 px-3 py-1.5'>
                    <span className='w-6 shrink-0 text-end text-muted-foreground tabular-nums'>{i + 1}</span>
                    <span className='min-w-0 break-all select-all'>{name}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
      </section>
        </div>
        <div className='min-w-0 @4xl/content:col-start-1 @4xl/content:row-span-2 @4xl/content:row-start-1'>
      <section className={cn(panel, 'grid content-start gap-4 p-4 sm:p-5')}>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div>
              <h3 className='font-serif text-xl font-semibold'>Foto</h3>
              <p className='text-sm tabular-nums text-muted-foreground'>
                {g.progress.ready} siap dari {g.progress.total}
                {g.progress.failed > 0 && <span className='text-destructive'>, {g.progress.failed} gagal</span>}
              </p>
            </div>
            {failed.length > 0 && g.status !== 'processing' && (
              <Button size='sm' variant='outline' onClick={() => retry.mutate()} disabled={retry.isPending || (!fromLink && !cfg)}>
                {retry.isPending ? <Loader2 className='animate-spin' /> : <RotateCw />}
                Coba lagi yang gagal
              </Button>
            )}
          </div>
          <PhotoPreview galleryId={g.id} photos={g.photos} selectedCount={picked.length} />
          {failed.length > 0 && (
            <ul className='grid gap-1 text-sm'>
              {failed.slice(0, 20).map((p) => (
                <li key={p.position} className='flex flex-wrap gap-x-2'>
                  <span className='font-medium'>{p.name ?? `Foto ${p.position + 1}`}</span>
                  <span className='text-muted-foreground'>{p.error ?? 'gagal'}</span>
                </li>
              ))}
              {failed.length > 20 && <li className='text-muted-foreground'>dan {failed.length - 20} lainnya</li>}
            </ul>
          )}
      </section>
        </div>
        <div className='min-w-0 @4xl/content:col-start-2 @4xl/content:row-start-2'>
      <section className={cn(panel, 'grid gap-3 border-destructive/30 p-4')}>
          <div>
            <h3 className='font-serif text-xl font-semibold'>Hapus galeri</h3>
            <p className='text-sm text-muted-foreground'>
              {g.status === 'processing'
                ? 'Tunggu sampai foto selesai diproses.'
                : 'Permanen. Foto asli di Drive tetap aman.'}
            </p>
          </div>
          <Button variant='outline' className='text-destructive hover:text-destructive' disabled={g.status === 'processing'} onClick={() => setConfirmDelete(true)}>
            <Trash2 /> Hapus galeri
          </Button>
      </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(open) => !remove.isPending && setConfirmDelete(open)}
        title={`Hapus "${g.title}"?`}
        desc={
          <>
            <p>Yang akan hilang permanen:</p>
            <ul className='mt-2 list-disc ps-5'>
              <li>preview {g.progress.total} foto,</li>
              <li>pilihan klien{g.submittedAt ? ' yang sudah dikirim' : ''},</li>
              <li>link klien, yang langsung berhenti bekerja.</li>
            </ul>
            <p className='mt-2'>Foto asli di Google Drive tidak terhapus. Tindakan ini tidak bisa dibatalkan.</p>
          </>
        }
        confirmText={remove.isPending ? 'Menghapus…' : 'Hapus permanen'}
        cancelBtnText='Batal'
        destructive
        isLoading={remove.isPending}
        handleConfirm={() => remove.mutate()}
      />
    </div>
  )
}
