import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RotateCw } from 'lucide-react'
import { adminOverview, PLANS, type AdminOverview } from '@memora/shared'
import { api, ApiError } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { NotFoundError } from '../errors/not-found-error'
import { formatBytes, formatDate, percent } from './format'

function Card({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border bg-card p-4 sm:p-5', className)}>
      <div className='mb-3 flex items-baseline justify-between gap-2'>
        <h3 className='font-serif text-xl font-semibold'>{title}</h3>
        {note && <span className='text-xs text-muted-foreground'>{note}</span>}
      </div>
      {children}
    </section>
  )
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className='rounded-xl border bg-card p-4'>
      <p className='text-sm text-muted-foreground'>{label}</p>
      <p className='font-serif text-3xl font-semibold tabular-nums'>{value}</p>
      {hint && <p className='text-xs text-muted-foreground'>{hint}</p>}
    </div>
  )
}

function Row({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <div className='grid gap-1'>
      <div className='flex justify-between gap-2 text-sm'>
        <span>{label}</span>
        <span className='font-medium tabular-nums'>{value}</span>
      </div>
      <div className='h-2 overflow-hidden rounded-full bg-muted'>
        <div className='h-full rounded-full bg-primary' style={{ width: `${Math.min(100, share)}%` }} />
      </div>
    </div>
  )
}

function Studios({ list }: { list: AdminOverview['list'] }) {
  const [q, setQ] = useState('')
  const shown = list.filter((s) => `${s.name} ${s.email ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Card title='Daftar studio' note={`${list.length} studio`}>
      <Input type='search' aria-label='Cari studio' placeholder='Cari nama atau email…' value={q} onChange={(e) => setQ(e.target.value)} className='mb-3 max-w-xs' />
      <div className='overflow-x-auto'>
        <table className='w-full min-w-160 text-sm'>
          <thead className='text-left text-muted-foreground'>
            <tr className='border-b'>
              <th className='py-2 font-medium'>Studio</th>
              <th className='font-medium'>Paket</th>
              <th className='text-right font-medium'>Galeri</th>
              <th className='text-right font-medium'>Foto</th>
              <th className='text-right font-medium'>Storage</th>
              <th className='text-right font-medium'>Daftar</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id} className='border-b last:border-0'>
                <td className='py-2 pe-3'>
                  <span className='block font-medium'>{s.name}</span>
                  <span className='block text-muted-foreground'>{s.email ?? '—'}</span>
                </td>
                <td>
                  {PLANS[s.plan].name}
                  {s.nearLimit && <span className='ms-2 rounded-full bg-warning/10 px-2 py-0.5 text-xs text-warning'>hampir penuh</span>}
                </td>
                <td className='text-right tabular-nums'>{s.galleries}</td>
                <td className='text-right tabular-nums'>{s.photos}</td>
                <td className='text-right tabular-nums'>{formatBytes(s.bytes)}</td>
                <td className='text-right whitespace-nowrap'>{formatDate(s.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && <p className='py-4 text-center text-sm text-muted-foreground'>Tidak ada studio yang cocok.</p>}
    </Card>
  )
}

function Overview({ data }: { data: AdminOverview }) {
  const { studios, funnel, galleries, storage, plans } = data
  const left = storage.bytes !== null && storage.quotaBytes !== null ? Math.max(0, storage.quotaBytes - storage.bytes) : null
  const peak = Math.max(1, ...data.weekly.map((w) => w.count))
  const heaviest = [...data.list].filter((s) => s.bytes).sort((a, b) => b.bytes! - a.bytes!).slice(0, 10)
  const upsell = data.list.filter((s) => s.nearLimit).length

  return (
    <div className='grid gap-4'>
      <div className='grid grid-cols-2 gap-3 @3xl/content:grid-cols-4'>
        <Stat label='Studio' value={studios.total} hint={`+${studios.today} hari ini · +${studios.last7} 7 hari · +${studios.last30} 30 hari`} />
        <Stat label='Studio aktif' value={studios.active30} hint='30 hari terakhir' />
        <Stat label='Galeri' value={galleries.total} hint={`${galleries.submitted} sudah dipilih klien · ${galleries.failed} gagal`} />
        <Stat label='Foto' value={data.photos.toLocaleString('id-ID')} />
      </div>

      <div className='grid gap-4 @3xl/content:grid-cols-2'>
        <Card title='Studio baru' note='per 7 hari'>
          <ul className='flex h-36 items-end gap-2'>
            {data.weekly.map((w) => (
              <li key={w.start} className='flex h-full flex-1 flex-col items-center justify-end gap-1' title={`Mulai ${formatDate(w.start)}: ${w.count}`}>
                <span className='text-xs tabular-nums'>{w.count}</span>
                <span className='w-full rounded-t bg-primary' style={{ height: `${(w.count / peak) * 75}%`, minHeight: 2 }} />
                <span className='text-[10px] whitespace-nowrap text-muted-foreground'>{new Date(w.start).toLocaleDateString('id-ID', { day: 'numeric', month: 'numeric' })}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title='Corong' note='dari semua studio'>
          <div className='grid gap-3'>
            {(
              [
                ['Mendaftar', funnel.registered],
                ['Membuat galeri', funnel.createdGallery],
                ['Klien mengirim pilihan', funnel.gotSelection],
              ] as const
            ).map(([label, n]) => (
              <Row key={label} label={label} value={`${n} · ${percent(n, funnel.registered)}%`} share={percent(n, funnel.registered)} />
            ))}
          </div>
        </Card>

        <Card title='Storage' note={storage.quotaBytes === null ? 'kuota belum diisi' : `kuota ${formatBytes(storage.quotaBytes)}`}>
          <p className='text-sm'>
            Terpakai <span className='font-serif text-2xl font-semibold'>{formatBytes(storage.bytes)}</span>
            {left !== null && <span className='text-muted-foreground'> · sisa {formatBytes(left)}</span>}
          </p>
          {storage.bytes !== null && storage.quotaBytes !== null && (
            <div className='mt-2 h-2 overflow-hidden rounded-full bg-muted'>
              <div className='h-full rounded-full bg-primary' style={{ width: `${Math.min(100, percent(storage.bytes, storage.quotaBytes))}%` }} />
            </div>
          )}
          {heaviest.length > 0 && (
            <ol className='mt-4 grid gap-1 text-sm'>
              {heaviest.map((s) => (
                <li key={s.id} className='flex justify-between gap-2'>
                  <span className='truncate'>{s.name}</span>
                  <span className='tabular-nums'>{formatBytes(s.bytes)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title='Paket' note={`${upsell} hampir mentok di Gratis`}>
          <div className='grid gap-3'>
            {(['free', 'pro', 'unlimited'] as const).map((p) => (
              <Row key={p} label={PLANS[p].name} value={`${plans[p]} studio`} share={percent(plans[p], studios.total)} />
            ))}
          </div>
        </Card>
      </div>

      <Studios list={data.list} />
    </div>
  )
}

export function AdminPage() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: ({ signal }) => api('/api/admin/overview', { schema: adminOverview, signal }),
    retry: false,
    // Data lintas studio tidak disimpan setelah halaman ditinggalkan.
    gcTime: 0,
  })

  useEffect(() => {
    document.title = 'Memora'
  }, [])

  // Bukan admin: tampil sama seperti alamat yang tidak ada.
  if (error instanceof ApiError && error.status === 404) return <NotFoundError />

  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-2'>
          <ThemeSwitch />
        </div>
      </Header>
      <Main>
        {isPending ? (
          <div className='grid gap-4' aria-busy>
            <Skeleton className='h-10 w-48' />
            <Skeleton className='h-40 w-full' />
          </div>
        ) : error ? (
          <div className='flex items-center gap-3 text-sm'>
            <span className='text-destructive'>{messageOf(error)}</span>
            <Button variant='outline' size='sm' onClick={() => refetch()}>
              Coba lagi
            </Button>
          </div>
        ) : (
          <>
            <div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
              <h2 className='font-serif text-3xl font-semibold tracking-tight'>Ringkasan Memora</h2>
              <Button variant='outline' size='sm' className='rounded-full' disabled={isFetching} onClick={() => refetch()}>
                <RotateCw className={cn(isFetching && 'animate-spin')} /> Muat ulang
              </Button>
            </div>
            <Overview data={data} />
          </>
        )}
      </Main>
    </>
  )
}
