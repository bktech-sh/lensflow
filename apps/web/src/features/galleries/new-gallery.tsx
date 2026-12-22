import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, FolderOpen, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { createGalleryInput, galleryCreated, quotaMessage } from '@memora/shared'
import { api } from '@/lib/api'
import { describeExpansion, DRIVE_SCOPES, DriveError, expandSelection, MAX_PHOTOS, type Expansion } from '@/lib/drive'
import { loadPicker, openDrivePicker, pickerConfig, requestDriveToken } from '@/lib/google'
import { messageOf } from '@/lib/handle-server-error'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { denialFor, UsageNote, useUsage } from './usage'

interface Picked {
  token: string
  names: string[]
  expansion: Expansion
}

export function NewGalleryPage() {
  const cfg = pickerConfig()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [maxSelect, setMaxSelect] = useState('')
  const [picked, setPicked] = useState<Picked | null>(null)
  const [busy, setBusy] = useState<'loading' | 'picking' | null>(cfg ? 'loading' : null)
  const [pickError, setPickError] = useState<string | null>(null)
  const usage = useUsage().data
  const ready = useRef(false)

  // Muat skrip Google lebih dulu supaya popup izin tidak diblokir browser saat tombol ditekan.
  useEffect(() => {
    if (!cfg) return
    let alive = true
    loadPicker()
      .then(() => {
        ready.current = true
        if (alive) setBusy(null)
      })
      .catch(() => {
        if (alive) {
          setBusy(null)
          setPickError('Gagal memuat Google. Periksa koneksi lalu muat ulang halaman.')
        }
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pick = async () => {
    if (!cfg || !ready.current) return
    setPickError(null)
    setBusy('picking')
    try {
      const token = await requestDriveToken(cfg.clientId, DRIVE_SCOPES)
      const docs = await openDrivePicker(cfg, token)
      if (!docs) return
      if (docs.length === 0) {
        setPickError('Tidak ada yang dipilih.')
        return
      }
      const expansion = await expandSelection(docs, token)
      setPicked({ token, names: docs.map((d) => d.name ?? '').filter(Boolean), expansion })
      if (!titleTouched && docs.length === 1 && docs[0]?.name) setTitle(docs[0].name.slice(0, 120))
    } catch (e) {
      setPicked(null)
      setPickError(
        e instanceof DriveError
          ? e.message
          : e instanceof Error && /popup|access_denied|ditolak/i.test(e.message)
            ? 'Izin Google tidak diberikan.'
            : 'Gagal membaca pilihan dari Drive. Coba lagi.'
      )
    } finally {
      setBusy(null)
    }
  }

  const parsedMax = maxSelect.trim() === '' ? null : Number(maxSelect)
  const payload = picked
    ? createGalleryInput.safeParse({ title, maxSelect: parsedMax, driveFileIds: picked.expansion.ids })
    : null
  const maxInvalid = parsedMax !== null && (!Number.isInteger(parsedMax) || parsedMax < 1)
  const denial = usage && picked ? denialFor(usage, picked.expansion.ids.length) : null
  const quotaNote = usage && denial ? quotaMessage(usage.plan, denial, picked!.expansion.ids.length) : null
  const canCreate = !!picked && picked.expansion.ids.length > 0 && !picked.expansion.overLimit && !!payload?.success && !maxInvalid && !denial

  const create = useMutation({
    mutationFn: () =>
      api('/api/galleries', {
        method: 'POST',
        body: { ...payload!.data, driveAccessToken: picked!.token },
        schema: galleryCreated,
      }),
    onSuccess: async (g) => {
      await qc.invalidateQueries({ queryKey: ['galleries'] })
      await qc.invalidateQueries({ queryKey: ['usage'] })
      toast.success('Galeri dibuat. Foto sedang disiapkan.')
      await navigate({ to: '/galleries/$id', params: { id: g.id } })
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const note = picked ? describeExpansion(picked.expansion) : ''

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
        <div className='mb-6'>
          <h2 className='text-2xl font-semibold tracking-tight'>Galeri baru</h2>
          <p className='text-muted-foreground'>Pilih foto dari Google Drive. Foto asli tetap di Drive-mu; yang disalin hanya versi preview.</p>
          <UsageNote />
        </div>

        {!cfg && (
          <Alert className='mb-4'>
            <AlertTitle>Google Drive belum disiapkan</AlertTitle>
            <AlertDescription>
              {/* Dibungkus satu <p>: AlertDescription adalah grid, jadi tiap <code> akan jadi baris sendiri. */}
              <p>
                Isi <code>VITE_GOOGLE_CLIENT_ID</code>, <code>VITE_GOOGLE_API_KEY</code>, dan <code>VITE_GOOGLE_APP_ID</code> di <code>apps/web/.env.local</code>, lalu mulai ulang server web.
              </p>
            </AlertDescription>
          </Alert>
        )}

        <div className='grid max-w-xl gap-6'>
          <Card>
            <CardContent className='grid gap-4 py-6'>
              <div className='grid gap-2'>
                <Label>Foto</Label>
                <div className='flex flex-wrap items-center gap-3'>
                  <Button type='button' variant={picked ? 'outline' : 'default'} onClick={pick} disabled={!cfg || busy !== null}>
                    {busy ? <Loader2 className='animate-spin' /> : <FolderOpen />}
                    {busy === 'picking' ? 'Membaca Drive…' : picked ? 'Pilih ulang' : 'Pilih dari Google Drive'}
                  </Button>
                  {picked && (
                    <p className='text-sm' role='status'>
                      <span className='font-medium tabular-nums'>{picked.expansion.ids.length}</span> foto ditemukan
                      {picked.names.length > 0 && <span className='text-muted-foreground'> di {picked.names.slice(0, 2).join(', ')}{picked.names.length > 2 ? ` dan ${picked.names.length - 2} lainnya` : ''}</span>}
                    </p>
                  )}
                </div>
                {pickError && (
                  <p role='alert' className='text-sm text-destructive'>
                    {pickError}
                  </p>
                )}
                {note && <p className='text-sm text-muted-foreground'>{note}</p>}
                {picked?.expansion.ids.length === 0 && !note && <p className='text-sm text-muted-foreground'>Tidak ada foto yang bisa dipakai di pilihan ini.</p>}
              </div>

              <div className='grid gap-2'>
                <Label htmlFor='title'>Judul galeri</Label>
                <Input
                  id='title'
                  value={title}
                  maxLength={120}
                  placeholder='Wedding Cila & Bima'
                  onChange={(e) => {
                    setTitle(e.target.value)
                    setTitleTouched(true)
                  }}
                />
                <p className='text-sm text-muted-foreground'>Klien melihat judul ini di halaman galeri.</p>
              </div>

              <div className='grid gap-2'>
                <Label htmlFor='max'>Batas jumlah foto yang boleh dipilih klien</Label>
                <Input
                  id='max'
                  inputMode='numeric'
                  value={maxSelect}
                  placeholder='Kosongkan bila tanpa batas'
                  aria-invalid={maxInvalid}
                  onChange={(e) => setMaxSelect(e.target.value.replace(/[^\d]/g, ''))}
                  className='max-w-48'
                />
                {maxInvalid && <p className='text-sm text-destructive'>Isi bilangan bulat mulai dari 1.</p>}
              </div>
            </CardContent>
          </Card>

          <div className='flex items-center gap-3'>
            <Button onClick={() => create.mutate()} disabled={!canCreate || create.isPending}>
              {create.isPending && <Loader2 className='animate-spin' />}
              Buat galeri
            </Button>
            {picked && picked.expansion.ids.length > MAX_PHOTOS && <p className='text-sm text-destructive'>Maksimal {MAX_PHOTOS} foto per galeri.</p>}
            {picked && !title.trim() && picked.expansion.ids.length > 0 && <p className='text-sm text-muted-foreground'>Isi judul dulu.</p>}
          </div>
          {quotaNote && (
            <p role='alert' className='text-sm text-destructive'>
              {quotaNote}
            </p>
          )}
        </div>
      </Main>
    </>
  )
}
