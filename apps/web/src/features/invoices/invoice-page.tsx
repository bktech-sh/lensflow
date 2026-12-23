import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { formatRupiah, INVOICE_STATUS_LABEL, publicInvoice, type PublicInvoice } from '@memora/shared'
import { api, ApiError, apiUrl } from '@/lib/api'
import { Logo } from '@/assets/logo'
import { BrandTheme } from '@/components/brand-theme'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { longDate, STATUS_CLASS } from './format'

const base = (token: string) => `/api/i/${encodeURIComponent(token)}`

export function InvoicePage({ token }: { token: string }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['public-invoice', token],
    queryFn: ({ signal }) => api(base(token), { auth: false, schema: publicInvoice, signal }),
    retry: (count, e) => !(e instanceof ApiError && [404, 429].includes(e.status)) && count < 2,
  })
  useEffect(() => {
    if (data) document.title = `${data.number} · ${data.studio}`
  }, [data])

  if (isPending) {
    return (
      <main className='mx-auto grid max-w-xl gap-4 p-4' aria-busy='true' aria-label='Memuat invoice'>
        <Skeleton className='h-16 w-full' />
        <Skeleton className='h-72 w-full' />
      </main>
    )
  }
  if (error || !data) {
    const missing = error instanceof ApiError && error.status === 404
    return (
      <main className='grid min-h-svh place-items-center px-6 text-center'>
        <div className='grid max-w-sm gap-2'>
          <h1 className='font-serif text-2xl font-semibold'>{missing ? 'Invoice tidak ditemukan' : 'Invoice belum bisa dimuat'}</h1>
          <p className='text-muted-foreground'>{missing ? 'Minta link terbaru ke fotografermu.' : 'Periksa koneksi internetmu.'}</p>
          {!missing && (
            <Button className='mx-auto mt-2' onClick={() => refetch()}>
              Coba lagi
            </Button>
          )}
        </div>
      </main>
    )
  }
  return <Invoice token={token} data={data} />
}

async function copy(number: string) {
  try {
    await navigator.clipboard.writeText(number)
    toast.success('Nomor disalin.')
  } catch {
    toast.error('Tidak bisa menyalin. Tahan nomornya untuk menyalin.')
  }
}

function Invoice({ token, data }: { token: string; data: PublicInvoice }) {
  const rest = Math.max(0, data.total - data.paid)
  const hasPayment = data.payment.accounts.length > 0 || data.payment.qris !== null

  return (
    <main className='mx-auto grid max-w-xl gap-4 p-4 pb-10'>
      <BrandTheme color={data.color} />
      <header className='flex items-center gap-4 pt-2'>
        {data.logo && <img src={apiUrl(`${base(token)}/logo?v=${data.logo}`)} alt='' className='size-14 rounded-full border object-cover' />}
        <div className='min-w-0 flex-1'>
          <p className='truncate font-serif text-2xl font-semibold'>{data.studio}</p>
          <p className='text-sm text-muted-foreground'>Invoice {data.number}</p>
        </div>
        <Badge className={STATUS_CLASS[data.status]}>{INVOICE_STATUS_LABEL[data.status]}</Badge>
      </header>

      <section className='grid gap-4 rounded-xl border bg-card p-4 sm:p-5'>
        <dl className='grid grid-cols-2 gap-3 text-sm'>
          {[
            ...(data.clientName ? [['Untuk', data.clientName]] : []),
            ['Galeri', data.title],
            ['Tanggal', longDate(data.createdAt)],
            ['Jatuh tempo', data.dueDate ? longDate(data.dueDate) : '-'],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className='text-muted-foreground'>{label}</dt>
              <dd className='font-medium break-words'>{value}</dd>
            </div>
          ))}
        </dl>

        <table className='w-full text-sm tabular-nums'>
          <tbody>
            {data.items.map((item, i) => (
              <tr key={i} className='border-t'>
                <td className='py-2 pe-3'>{item.label}</td>
                <td className='text-right whitespace-nowrap'>{formatRupiah(item.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className='border-t-2'>
              <th className='py-2 text-left font-medium'>Total</th>
              <td className='text-right font-medium'>{formatRupiah(data.total)}</td>
            </tr>
            <tr>
              <th className='text-left font-normal text-muted-foreground'>Sudah dibayar</th>
              <td className='text-right text-muted-foreground'>{formatRupiah(data.paid)}</td>
            </tr>
          </tfoot>
        </table>

        <div className='rounded-lg bg-primary/10 p-4 text-center text-primary'>
          <p className='text-sm'>{rest > 0 ? 'Sisa tagihan' : 'Lunas, terima kasih'}</p>
          <p className='font-serif text-4xl font-semibold lining-nums tabular-nums'>{formatRupiah(rest)}</p>
        </div>
        {data.note && <p className='text-sm whitespace-pre-line'>{data.note}</p>}
      </section>

      {rest > 0 && hasPayment && (
        <section className='grid justify-items-center gap-3 rounded-xl border bg-card p-4 text-center'>
          <h2 className='font-serif text-xl font-semibold'>Cara bayar</h2>
          {data.payment.accounts.length > 0 && (
            <ul className='grid w-full gap-2 text-left'>
              {data.payment.accounts.map((a, i) => (
                <li key={i} className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2'>
                  <div className='min-w-0'>
                    <p className='text-sm text-muted-foreground'>{a.bank}</p>
                    <p className='font-medium break-all tabular-nums select-all'>{a.number}</p>
                    {a.holder && <p className='text-sm text-muted-foreground'>a.n. {a.holder}</p>}
                  </div>
                  <Button size='sm' variant='outline' className='print:hidden' aria-label={`Salin nomor ${a.bank}`} onClick={() => copy(a.number)}>
                    <Copy /> Salin
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {data.payment.qris && <img src={apiUrl(`${base(token)}/qris?v=${data.payment.qris}`)} alt='QRIS studio' className='w-full max-w-64 rounded-md border' />}
          <p className='text-sm text-muted-foreground'>Setelah bayar, kirim buktinya ke {data.studio}.</p>
        </section>
      )}

      <div className='flex flex-wrap justify-center gap-2 print:hidden'>
        {data.gallery && (
          <Button asChild>
            <a href={`/s/${data.gallery}`}>Buka galeri foto</a>
          </Button>
        )}
        <Button variant='outline' onClick={() => window.print()}>
          <Printer /> Cetak atau simpan PDF
        </Button>
      </div>
      {data.locked && <p className='text-center text-sm text-muted-foreground print:hidden'>Galeri foto terbuka setelah pembayaranmu dicatat studio.</p>}

      <footer className='flex items-center justify-center gap-2 pt-2 font-serif text-muted-foreground'>
        <Logo className='size-4' aria-hidden /> Memora
      </footer>
    </main>
  )
}
