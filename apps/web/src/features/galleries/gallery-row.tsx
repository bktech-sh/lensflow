import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Check, Copy, Loader2, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { galleryDetail, type GalleryListItem } from '@memora/shared'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Cover, panel } from './dashboard'
import { clientUrl, selectedFileNames, whatsappUrl } from './share'
import { inTab } from './summary'

const STATUS = {
  processing: { label: 'Diproses', className: 'bg-warning/15 text-warning' },
  ready: { label: 'Siap', className: 'bg-success/15 text-success' },
  failed: { label: 'Gagal', className: 'bg-destructive/15 text-destructive' },
} as const

const dateFmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' })

function selectionLabel(g: GalleryListItem) {
  if (!g.submittedAt) return g.selectedCount > 0 ? `${g.selectedCount} dipilih, belum dikirim` : 'Klien belum memilih'
  return g.changedSinceSubmit ? `${g.selectedCount} dipilih, diubah setelah dikirim` : `${g.selectedCount} foto dikirim klien`
}

async function fileNames(id: string) {
  const detail = await api(`/api/galleries/${encodeURIComponent(id)}`, { schema: galleryDetail })
  const names = selectedFileNames(detail.photos)
  if (!names) throw new Error('kosong')
  return names
}

function CopyNames({ id }: { id: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')

  async function onClick() {
    setState('busy')
    try {
      const names = fileNames(id)
      // Safari hanya mengizinkan tulis clipboard yang dimulai langsung dari klik, jadi isinya diberikan sebagai janji.
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': names.then((t) => new Blob([t], { type: 'text/plain' })) })])
      } else {
        await navigator.clipboard.writeText(await names)
      }
      toast.success('Nama file disalin. Tempel di pencarian nama file Lightroom.')
      setState('done')
      setTimeout(() => setState('idle'), 1500)
    } catch {
      toast.error('Tidak bisa menyalin. Buka galerinya, lalu salin dari kolom Pilihan klien.')
      setState('idle')
    }
  }

  return (
    <Button type='button' size='sm' onClick={onClick} disabled={state === 'busy'}>
      {state === 'busy' ? <Loader2 className='animate-spin' /> : state === 'done' ? <Check /> : <Copy />}
      Salin nama file
    </Button>
  )
}

export function GalleryRow({ g }: { g: GalleryListItem }) {
  return (
    <li className={cn(panel, 'flex flex-wrap items-center gap-4 p-3')}>
      <Link to='/galleries/$id' params={{ id: g.id }} className='group flex min-w-0 flex-1 basis-72 items-center gap-4 rounded-lg focus-visible:ring-2 focus-visible:ring-ring'>
        <Cover g={g} className='h-20 w-24 shrink-0 overflow-hidden rounded-lg' />
        <span className='min-w-0'>
          <span className='block truncate font-serif text-xl font-semibold group-hover:underline'>{g.title}</span>
          <span className='block text-sm text-muted-foreground tabular-nums'>
            {g.status === 'processing' ? `${g.ready} dari ${g.total} foto` : `${g.ready} foto`} · {dateFmt.format(new Date(g.createdAt))}
            {g.failed > 0 && <span className='text-destructive'> · {g.failed} gagal</span>}
          </span>
          <span className={cn('block text-sm', g.submittedAt ? 'font-medium text-primary' : 'text-muted-foreground')}>{selectionLabel(g)}</span>
        </span>
      </Link>
      <div className='flex flex-wrap items-center gap-2'>
        {g.status !== 'ready' && (
          <Badge variant='outline' className={`border-0 ${STATUS[g.status].className}`}>
            {STATUS[g.status].label}
          </Badge>
        )}
        {g.accessClosed && (
          <Badge variant='outline' className='border-0 bg-muted text-muted-foreground'>
            Akses ditutup
          </Badge>
        )}
        {g.submittedAt && <CopyNames id={g.id} />}
        {inTab(g, 'waiting') && g.clientToken && (
          <Button asChild variant='outline' size='sm'>
            <a href={whatsappUrl(g.title, clientUrl(window.location.origin, g.clientToken))} target='_blank' rel='noopener noreferrer'>
              <MessageCircle /> Ingatkan lewat WhatsApp
            </a>
          </Button>
        )}
      </div>
    </li>
  )
}
