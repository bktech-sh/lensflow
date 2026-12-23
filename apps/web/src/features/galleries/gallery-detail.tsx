import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Check, Copy, ExternalLink, Loader2, MessageCircle, RotateCw, Trash2 } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { PhotoPreview } from './photo-preview'
import { clientUrl, selectedFileNames, selectionSummary, whatsappUrl } from './share'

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
    toast.error('Tidak bisa menyalin. Salin manual dari kolomnya.')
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
          <div className='grid max-w-3xl gap-4' aria-busy>
            <Skeleton className='h-8 w-64' />
            <Skeleton className='h-32 w-full' />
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

  const pct = g.progress.total ? Math.round(((g.progress.ready + g.progress.failed) / g.progress.total) * 100) : 0

  return (
    <div className='grid max-w-3xl gap-6'>
      <div className='flex flex-wrap items-center gap-3'>
        <h2 className='text-2xl font-semibold tracking-tight'>{g.title}</h2>
        <Badge variant='outline' className={`border-0 ${STATUS[g.status].className}`}>
          {STATUS[g.status].label}
        </Badge>
      </div>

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

      <Card>
        <CardContent className='grid gap-3 py-5'>
          <div>
            <h3 className='font-medium'>Link untuk klien</h3>
            <p className='text-sm text-muted-foreground'>Kirim setelah pembayaran beres. Siapa pun yang memegang link ini bisa melihat dan memilih foto.</p>
          </div>
          <div className='flex items-center justify-between gap-4 rounded-md border p-3'>
            <div>
              <label htmlFor='access' className='text-sm font-medium'>
                Akses klien {g.accessClosed ? 'ditutup' : 'terbuka'}
              </label>
              <p className='text-sm text-muted-foreground'>
                {g.accessClosed
                  ? 'Link menampilkan pesan "galeri ditutup". Pilihan klien tetap tersimpan.'
                  : 'Klien dengan link ini bisa melihat dan memilih foto. Tutup bila pembayaran belum beres.'}
              </p>
            </div>
            <Switch id='access' checked={!g.accessClosed} disabled={access.isPending} onCheckedChange={(open) => access.mutate(!open)} aria-label='Akses klien terbuka' />
          </div>
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label='Link untuk klien' />
          <div className='flex flex-wrap gap-2'>
            <CopyButton text={link} label='Salin link' done='Link disalin' />
            <Button asChild variant='outline' size='sm'>
              <a href={whatsappUrl(g.title, link)} target='_blank' rel='noopener noreferrer'>
                <MessageCircle /> Kirim lewat WhatsApp
              </a>
            </Button>
            <Button asChild variant='outline' size='sm'>
              <a href={link} target='_blank' rel='noopener noreferrer'>
                <ExternalLink /> Lihat sebagai klien
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className='grid gap-3 py-5'>
          <div>
            <h3 className='font-medium'>Pilihan klien</h3>
            <p className='text-sm text-muted-foreground' role='status'>
              {selectionSummary(g, picked.length)}
              {g.maxSelect !== null && ` Batas ${g.maxSelect} foto.`}
            </p>
          </div>
          {picked.length > 0 && (
            <>
              <textarea
                readOnly
                value={names}
                rows={Math.min(10, picked.length + 1)}
                onFocus={(e) => e.currentTarget.select()}
                aria-label='Nama file yang dipilih klien'
                className='w-full resize-y rounded-md border bg-background p-3 font-mono text-sm'
              />
              <div className='flex flex-wrap items-center gap-2'>
                <CopyButton text={names} label='Salin nama file' done={`${picked.length} nama file disalin`} />
                <span className='text-sm text-muted-foreground'>Tempel di pencarian nama file Lightroom.</span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className='grid gap-3 py-5'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div>
              <h3 className='font-medium'>Foto</h3>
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
        </CardContent>
      </Card>

      <Card className='border-destructive/30'>
        <CardContent className='flex flex-wrap items-center justify-between gap-3 py-5'>
          <div>
            <h3 className='font-medium'>Hapus galeri</h3>
            <p className='text-sm text-muted-foreground'>
              {g.status === 'processing'
                ? 'Tunggu sampai foto selesai diproses.'
                : 'Menghapus preview, pilihan klien, dan link klien secara permanen. Foto asli di Google Drive tidak ikut terhapus.'}
            </p>
          </div>
          <Button variant='outline' className='text-destructive hover:text-destructive' disabled={g.status === 'processing'} onClick={() => setConfirmDelete(true)}>
            <Trash2 /> Hapus galeri
          </Button>
        </CardContent>
      </Card>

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
