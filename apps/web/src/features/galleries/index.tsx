import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { galleryListItem, type GalleryListItem } from '@memora/shared'
import { z } from 'zod'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { messageOf } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Cover, Featured, NewGalleryButton, panel, Quota, RecentCards, Stats } from './dashboard'
import { featured, greeting } from './summary'
import { UsageNote, useUsage } from './usage'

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
  const usage = useUsage()
  const name = useAuthStore((s) => s.user?.name)
  const [query, setQuery] = useState('')

  const needle = query.trim().toLowerCase()
  const found = data?.filter((g) => g.title.toLowerCase().includes(needle))
  const top = data && featured(data)

  return (
    <>
      <Header fixed>
        <div className='relative w-full max-w-sm'>
          <Search className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' aria-hidden />
          <Input
            type='search'
            aria-label='Cari galeri'
            placeholder='Cari judul galeri…'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className='rounded-full bg-card ps-9'
          />
        </div>
        <div className='ms-auto flex items-center gap-2'>
          <ThemeSwitch />
        </div>
      </Header>
      <Main>
        <div className='mb-6 flex flex-wrap items-end justify-between gap-3'>
          <div>
          <h2 className='font-serif text-3xl font-semibold tracking-tight sm:text-4xl'>
            {greeting(new Date().getHours())}
            {name ? `, ${name.split(' ')[0]}` : ''}
          </h2>
          <UsageNote />
          </div>
          {/* Saat kolom kanan belum muat, tombol buat galeri ada di sini */}
          {data && data.length > 0 && (
            <div className='w-full sm:w-44 @4xl/content:hidden'>
              <NewGalleryButton />
            </div>
          )}
        </div>

        {isPending && (
          <div className='grid gap-3' aria-busy>
            <Skeleton className='h-52 w-full rounded-xl' />
            {Array.from({ length: 3 }, (_, i) => (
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

        {data && data.length > 0 && found && (
          <div className='grid grid-cols-1 gap-6 @4xl/content:grid-cols-[minmax(0,1fr)_16rem]'>
            <div className='grid min-w-0 grid-cols-1 content-start gap-6'>
              {!needle && (
                <>
                  {top && <Featured g={top} note={top.submittedAt ? 'Pilihan klien sudah masuk' : 'Galeri terbaru'} />}
                  <Stats list={data} />
                  <section aria-labelledby='recent-title' className='grid gap-3'>
                    <h3 id='recent-title' className='font-serif text-2xl font-semibold'>Galeri terbaru</h3>
                    <RecentCards list={data} />
                  </section>
                </>
              )}

              <section aria-labelledby='all-title' className={cn(panel, 'overflow-hidden')}>
                <h3 id='all-title' className='px-4 pt-4 pb-2 font-serif text-2xl font-semibold'>
                  {needle ? `Hasil pencarian (${found.length})` : 'Semua galeri'}
                </h3>
                {found.length === 0 ? (
                  <p className='px-4 pb-6 text-sm text-muted-foreground'>Tidak ada galeri dengan judul itu.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className='ps-4'>Judul</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Foto</TableHead>
                        <TableHead>Pilihan klien</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {found.map((g) => (
                        <TableRow key={g.id}>
                          <TableCell className='ps-4'>
                            <Link to='/galleries/$id' params={{ id: g.id }} className='flex items-center gap-3 underline-offset-4 hover:underline'>
                              <Cover g={g} className='size-10 shrink-0 overflow-hidden rounded-md' />
                              <span>
                                <span className='block font-medium'>{g.title}</span>
                                <span className='block text-xs text-muted-foreground'>{dateFmt.format(new Date(g.createdAt))}</span>
                              </span>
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
                          <TableCell className='min-w-32'>
                            <p className='text-sm tabular-nums'>
                              {g.ready}/{g.total}
                              {g.failed > 0 && <span className='ms-1 text-destructive'>({g.failed} gagal)</span>}
                            </p>
                            <div className='mt-1 h-1.5 w-24 rounded-full bg-muted' aria-hidden>
                              <div className='h-full rounded-full bg-primary' style={{ width: `${g.total ? (g.ready / g.total) * 100 : 0}%` }} />
                            </div>
                          </TableCell>
                          <TableCell>{selectionLabel(g)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </section>
            </div>

            <aside className='grid min-w-0 grid-cols-1 content-start gap-4'>
              <div className='hidden @4xl/content:block'>
                <NewGalleryButton />
              </div>
              {usage.data && <Quota usage={usage.data} />}
            </aside>
          </div>
        )}
      </Main>
    </>
  )
}
