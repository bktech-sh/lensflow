import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { studioLogo, type StudioLogo } from '@memora/shared'
import { api, apiBlob } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { Button } from '@/components/ui/button'

/** Sisi terpanjang logo yang disimpan. Tampil 64 px di galeri klien, jadi ini sudah tajam di layar retina. */
const LOGO_PX = 256

/** Mengecilkan gambar di browser lalu menjadikannya PNG, supaya transparansi tetap ada dan server tidak perlu mengolah gambar. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => {
    throw new Error('Berkas itu bukan gambar yang bisa dibaca.')
  })
  const scale = Math.min(1, LOGO_PX / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gambar tidak bisa diproses.'))), 'image/png'))
}

export function LogoField() {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const logo = useQuery({ queryKey: ['studio-logo'], queryFn: () => api('/api/studio', { schema: studioLogo }) })
  const version = logo.data?.version ?? null

  const image = useQuery({
    queryKey: ['studio-logo-img', version],
    queryFn: ({ signal }) => apiBlob('/api/studio/logo', signal),
    enabled: version !== null,
    staleTime: Infinity,
  })
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!image.data || version === null) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(image.data)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [image.data, version])

  const done = (data: StudioLogo, message: string) => {
    qc.setQueryData(['studio-logo'], data)
    toast.success(message)
  }
  const upload = useMutation({
    mutationFn: async (file: File) => api('/api/studio/logo', { method: 'PUT', body: await shrink(file), schema: studioLogo }),
    onSuccess: (d) => done(d, 'Logo disimpan.'),
    onError: (e) => toast.error(e instanceof Error ? e.message : messageOf(e)),
  })
  const remove = useMutation({
    mutationFn: () => api('/api/studio/logo', { method: 'DELETE', schema: studioLogo }),
    onSuccess: (d) => done(d, 'Logo dihapus.'),
    onError: (e) => toast.error(messageOf(e)),
  })
  const busy = upload.isPending || remove.isPending

  return (
    <div className='flex items-center gap-4'>
      <span className='grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border bg-background'>
        {url ? <img src={url} alt='Logo studio' className='size-full object-cover' /> : <ImagePlus className='size-6 text-muted-foreground' aria-hidden />}
      </span>
      <div className='min-w-0'>
        <p className='text-sm font-medium'>Logo studio</p>
        <p className='text-sm text-muted-foreground'>PNG, JPG, atau WebP.</p>
        <div className='mt-2 flex flex-wrap gap-2'>
          <Button type='button' variant='outline' size='sm' className='rounded-full' disabled={busy || logo.isPending} onClick={() => input.current?.click()}>
            {upload.isPending && <Loader2 className='animate-spin' />}
            {version ? 'Ganti' : 'Unggah'}
          </Button>
          {version && (
            <Button type='button' variant='ghost' size='sm' className='rounded-full' disabled={busy} onClick={() => remove.mutate()}>
              <Trash2 /> Hapus
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type='file'
        accept='image/png,image/jpeg,image/webp'
        className='hidden'
        aria-label='Pilih berkas logo'
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) upload.mutate(file)
        }}
      />
    </div>
  )
}
