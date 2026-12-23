import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { galleryListItem } from '@memora/shared'
import { z } from 'zod'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { NewGalleryButton, Quota } from './dashboard'
import { GalleryRow } from './gallery-row'
import { firstTab, greeting, inTab, TABS, type TabId } from './summary'
import { UsageNote, useUsage } from './usage'

export function GalleriesPage() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['galleries'],
    queryFn: () => api('/api/galleries', { schema: z.array(galleryListItem) }),
  })
  const usage = useUsage()
  const name = useAuthStore((s) => s.user?.name)
  const [query, setQuery] = useState('')

  const [picked, setPicked] = useState<TabId | null>(null)

  const needle = query.trim().toLowerCase()
  const tab = picked ?? firstTab(data ?? [])
  // Pencarian melihat semua galeri, apa pun tab yang sedang dibuka.
  const shown = data?.filter((g) => (needle ? g.title.toLowerCase().includes(needle) : inTab(g, tab))) ?? []
  const limited = usage.data && (usage.data.limits.maxPhotos !== null || usage.data.limits.maxGalleries !== null)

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
          {data && data.length > 0 && <NewGalleryButton />}
        </div>

        {isPending && (
          <div className='grid gap-3' aria-busy>
            {Array.from({ length: 3 }, (_, k) => (
              <Skeleton key={k} className='h-26 w-full rounded-xl' />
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
          <div className={limited ? 'grid grid-cols-1 items-start gap-6 @4xl/content:grid-cols-[minmax(0,1fr)_16rem]' : ''}>
            <div className='grid min-w-0 grid-cols-1 gap-3'>
              {needle ? (
                <p className='text-sm text-muted-foreground' role='status'>
                  {shown.length} galeri cocok dengan "{query.trim()}"
                </p>
              ) : (
                <div className='flex flex-wrap gap-2' role='group' aria-label='Saring galeri'>
                  {TABS.map((t) => (
                    <Button key={t.id} type='button' size='sm' variant={tab === t.id ? 'default' : 'outline'} aria-pressed={tab === t.id} className='rounded-full' onClick={() => setPicked(t.id)}>
                      {t.label} ({data.filter((g) => inTab(g, t.id)).length})
                    </Button>
                  ))}
                </div>
              )}

              {shown.length === 0 ? (
                <p className='rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground'>
                  {needle ? 'Tidak ada galeri dengan judul itu.' : TABS.find((t) => t.id === tab)?.empty}
                </p>
              ) : (
                <ul className='grid grid-cols-1 gap-3'>
                  {shown.map((g) => (
                    <GalleryRow key={g.id} g={g} />
                  ))}
                </ul>
              )}
            </div>
            {limited && usage.data && <Quota usage={usage.data} />}
          </div>
        )}
      </Main>
    </>
  )
}
