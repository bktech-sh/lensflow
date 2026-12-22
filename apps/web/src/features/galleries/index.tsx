import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { galleryListItem, type GalleryListItem } from '@memora/shared'
import { z } from 'zod'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { UsageNote } from './usage'

const STATUS = {
  processing: { label: 'Diproses', className: 'bg-warning/15 text-warning' },
  ready: { label: 'Siap', className: 'bg-success/15 text-success' },
  failed: { label: 'Gagal', className: 'bg-destructive/15 text-destructive' },
} as const

const dateFmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' })

function selectionLabel(g: GalleryListItem) {
  if (!g.submittedAt) return g.selectedCount > 0 ? `${g.selectedCount} dipilih (belum dikirim)` : 'Belum ada'
  return g.changedSinceSubmit ? `${g.selectedCount} dipilih (diubah setelah kirim)` : `${g.selectedCount} dikirim`
}

export function GalleriesPage() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['galleries'],
    queryFn: () => api('/api/galleries', { schema: z.array(galleryListItem) }),
  })

  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-2'>
          <ThemeSwitch />
        </div>
      </Header>
      <Main>
        <div className='mb-6 flex flex-wrap items-end justify-between gap-3'>
          <div>
            <h2 className='text-2xl font-semibold tracking-tight'>Galeri</h2>
            <p className='text-muted-foreground'>Galeri foto yang kamu bagikan ke klien, dan pilihan mereka.</p>
            <UsageNote />
          </div>
          <Button asChild>
            <Link to='/galleries/new'>
              <Plus /> Galeri baru
            </Link>
          </Button>
        </div>

        {isPending && (
          <div className='grid gap-2' aria-busy>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className='h-12 w-full' />
            ))}
          </div>
        )}

        {error && (
          <Card>
            <CardContent className='grid gap-3 py-6 text-center'>
              <p className='font-medium'>Galeri belum bisa dimuat</p>
              <p className='text-sm text-muted-foreground'>{messageOf(error)}</p>
              <button className='mx-auto text-sm underline underline-offset-4' onClick={() => refetch()}>
                Coba lagi
              </button>
            </CardContent>
          </Card>
        )}

        {data && data.length === 0 && (
          <Card>
            <CardContent className='py-10 text-center'>
              <p className='font-medium'>Belum ada galeri</p>
              <p className='text-sm text-muted-foreground'>Galeri yang kamu buat dari Google Drive akan muncul di sini.</p>
              <Button asChild className='mt-4'>
                <Link to='/galleries/new'>
                  <Plus /> Buat galeri pertama
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {data && data.length > 0 && (
          <div className='overflow-hidden rounded-lg border'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Judul</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Foto</TableHead>
                  <TableHead>Pilihan klien</TableHead>
                  <TableHead>Dibuat</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell className='font-medium'>
                      <Link to='/galleries/$id' params={{ id: g.id }} className='underline-offset-4 hover:underline'>
                        {g.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className='flex flex-wrap items-center gap-1'>
                        <Badge variant='outline' className={`border-0 ${STATUS[g.status].className}`}>
                          {STATUS[g.status].label}
                        </Badge>
                        {g.accessClosed && (
                          <Badge variant='outline' className='border-0 bg-muted text-muted-foreground'>
                            Akses ditutup
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className='tabular-nums'>
                      {g.ready}/{g.total}
                      {g.failed > 0 && <span className='ms-1 text-destructive'>({g.failed} gagal)</span>}
                    </TableCell>
                    <TableCell>{selectionLabel(g)}</TableCell>
                    <TableCell className='text-muted-foreground'>{dateFmt.format(new Date(g.createdAt))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Main>
    </>
  )
}
