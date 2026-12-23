import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  formatRupiah, INVOICE_STATUS_LABEL, invoiceTotal, ownerInvoiceResponse, statusOf,
  type InvoiceInput, type LockUntil, type OwnerInvoice,
} from '@memora/shared'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { WhatsappIcon } from '@/assets/whatsapp-icon'
import { invoiceKey, invoicePath, useInvoice } from './use-invoice'
import { invoiceUrl, invoiceWhatsapp, longDate, STATUS_CLASS, toAmount } from './format'

const rupiahText = (n: number) => (n ? n.toLocaleString('id-ID') : '')
const LOCKS: { value: LockUntil; label: string }[] = [
  { value: 'dp', label: 'Setelah DP' },
  { value: 'paid', label: 'Setelah lunas' },
]

interface Props {
  galleryId: string
  title: string
  whatsapp: string | undefined
}

export function InvoiceCard({ galleryId, title, whatsapp }: Props) {
  const qc = useQueryClient()
  const key = invoiceKey(galleryId)
  const path = invoicePath(galleryId)
  const { data, isPending, error, refetch } = useInvoice(galleryId)
  const [editing, setEditing] = useState(false)
  const invoice = data?.invoice ?? null

  const remove = useMutation({
    mutationFn: () => api(path, { method: 'DELETE' }),
    onSuccess: () => {
      qc.setQueryData(key, { invoice: null })
      setEditing(false)
      toast.success('Invoice dihapus.')
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const link = invoice ? invoiceUrl(window.location.origin, invoice.token) : ''

  return (
    <section className='grid gap-3 rounded-xl border bg-card p-3 sm:p-4'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='font-serif text-lg font-semibold sm:text-xl'>Invoice</h3>
        {invoice && <Badge className={STATUS_CLASS[invoice.status]}>{INVOICE_STATUS_LABEL[invoice.status]}</Badge>}
      </div>

      {isPending ? null : error ? (
        <div className='flex items-center gap-3 text-sm'>
          <span className='text-destructive'>{messageOf(error)}</span>
          <Button size='sm' variant='outline' onClick={() => refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : !invoice ? (
        <Button variant='outline' onClick={() => setEditing(true)}>
          <Plus /> Buat invoice
        </Button>
      ) : (
        <>
          <div className='text-sm'>
            <p className='text-muted-foreground'>
              {invoice.number}
              {invoice.dueDate && ` · jatuh tempo ${longDate(invoice.dueDate)}`}
            </p>
            <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
              <p className='font-serif text-2xl font-semibold lining-nums tabular-nums sm:text-3xl'>{formatRupiah(invoice.total)}</p>
              {invoice.status !== 'paid' && <p className='text-muted-foreground tabular-nums'>Sisa {formatRupiah(invoice.total - invoice.paid)}</p>}
            </div>
          </div>
          {invoice.locked && (
            <p className='rounded-md bg-warning/15 px-3 py-2 text-sm text-warning'>
              Galeri tertahan sampai {invoice.lockUntil === 'dp' ? 'DP masuk' : 'lunas'}.
            </p>
          )}
          <div className='flex flex-wrap gap-2'>
            <Button size='sm' variant='outline' onClick={() => setEditing(true)}>
              Ubah
            </Button>
            <Button size='sm' variant='outline' asChild>
              <a href={link} target='_blank' rel='noopener noreferrer'>
                Lihat
              </a>
            </Button>
            <Button size='sm' variant='outline' asChild>
              <a href={invoiceWhatsapp(invoice.number, title, link, whatsapp)} target='_blank' rel='noopener noreferrer'>
                <WhatsappIcon className='text-[#128C7E] dark:text-[#25D366]' /> Kirim
              </a>
            </Button>
          </div>
        </>
      )}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className='max-h-[90svh] max-w-md overflow-y-auto'>
          <DialogTitle>{invoice ? `Ubah ${invoice.number}` : 'Buat invoice'}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
          {editing && (
            <InvoiceForm
              path={path}
              initial={invoice}
              removing={remove.isPending}
              onRemove={invoice ? () => remove.mutate() : undefined}
              onSaved={(next) => {
                qc.setQueryData(key, { invoice: next })
                setEditing(false)
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function InvoiceForm({ path, initial, onSaved, onRemove, removing }: {
  path: string
  initial: OwnerInvoice | null
  onSaved: (v: OwnerInvoice) => void
  onRemove: (() => void) | undefined
  removing: boolean
}) {
  const [items, setItems] = useState(() => (initial?.items ?? [{ label: '', amount: 0 }]).map((i, id) => ({ ...i, id })))
  const [paid, setPaid] = useState(initial?.paid ?? 0)
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [lock, setLock] = useState<LockUntil>(initial?.lockUntil ?? 'none')
  const [confirming, setConfirming] = useState(false)

  const total = invoiceTotal(items)
  const status = statusOf(total, paid)
  const patch = (id: number, next: Partial<{ label: string; amount: number }>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...next } : i)))

  const save = useMutation({
    mutationFn: () => {
      const body: InvoiceInput = { items: items.map(({ label, amount }) => ({ label: label.trim(), amount })), paid, dueDate: dueDate || null, note, lockUntil: lock }
      if (body.items.some((i) => !i.label)) throw new Error('Isi nama tiap baris tagihan.')
      return api(path, { method: 'PUT', body, schema: ownerInvoiceResponse })
    },
    onSuccess: (r) => {
      toast.success('Invoice disimpan.')
      onSaved(r.invoice!)
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : messageOf(e)),
  })

  return (
    <form
      className='grid gap-4'
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <fieldset className='grid gap-2'>
        <legend className='mb-2 text-sm font-medium'>Tagihan</legend>
        {items.map((item, i) => (
          <div key={item.id} className='flex gap-2'>
            <Input aria-label={`Nama tagihan ${i + 1}`} placeholder='Paket foto' maxLength={100} value={item.label} onChange={(e) => patch(item.id, { label: e.target.value })} className='min-w-0 flex-1' />
            <Input aria-label={`Harga ${i + 1}`} placeholder='0' inputMode='numeric' value={rupiahText(item.amount)} onChange={(e) => patch(item.id, { amount: toAmount(e.target.value) })} className='w-32 text-end tabular-nums' />
            {items.length > 1 && (
              <Button type='button' size='icon' variant='ghost' aria-label={`Hapus baris ${i + 1}`} onClick={() => setItems((l) => l.filter((x) => x.id !== item.id))}>
                <Trash2 />
              </Button>
            )}
          </div>
        ))}
        {items.length < 20 && (
          <Button type='button' size='sm' variant='ghost' className='justify-self-start' onClick={() => setItems((l) => [...l, { id: Math.max(...l.map((x) => x.id)) + 1, label: '', amount: 0 }])}>
            <Plus /> Tambah baris
          </Button>
        )}
        <p className='flex justify-between border-t pt-2 font-medium tabular-nums'>
          <span>Total</span>
          <span>{formatRupiah(total)}</span>
        </p>
      </fieldset>

      <div className='grid gap-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <label htmlFor='paid' className='text-sm font-medium'>
            Sudah dibayar
          </label>
          <Badge className={STATUS_CLASS[status]}>{INVOICE_STATUS_LABEL[status]}</Badge>
        </div>
        <div className='flex gap-2'>
          <Input id='paid' inputMode='numeric' placeholder='0' value={rupiahText(paid)} onChange={(e) => setPaid(toAmount(e.target.value))} className='tabular-nums' />
          <Button type='button' variant='outline' onClick={() => setPaid(total)}>
            Lunas
          </Button>
        </div>
      </div>

      <div className='grid gap-1.5'>
        <label htmlFor='due' className='text-sm font-medium'>
          Jatuh tempo (opsional)
        </label>
        <Input id='due' type='date' value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      </div>

      <div className='grid gap-1.5'>
        <label htmlFor='note' className='text-sm font-medium'>
          Catatan (opsional)
        </label>
        <textarea id='note' rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className='rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring' />
      </div>

      <div className='grid gap-2 rounded-md border p-3'>
        <label className='flex items-center justify-between gap-3 text-sm font-medium'>
          Tutup galeri sampai dibayar
          <input type='checkbox' className='size-4 accent-primary' checked={lock !== 'none'} onChange={(e) => setLock(e.target.checked ? 'dp' : 'none')} />
        </label>
        {lock !== 'none' && (
          <div role='radiogroup' aria-label='Galeri dibuka' className='grid grid-cols-2 gap-2'>
            {LOCKS.map((o) => (
              <button
                key={o.value}
                type='button'
                role='radio'
                aria-checked={lock === o.value}
                onClick={() => setLock(o.value)}
                className={cn('rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring', lock === o.value && 'border-primary bg-primary/10 font-medium text-primary')}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        <p className='text-sm text-muted-foreground'>{lock === 'none' ? 'Klien tetap bisa memilih foto.' : 'Sebelum itu klien tidak bisa melihat foto.'}</p>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-2'>
        {onRemove ? (
          <Button type='button' variant='ghost' className='text-destructive hover:text-destructive' disabled={removing} onClick={() => (confirming ? onRemove() : setConfirming(true))}>
            <Trash2 /> {confirming ? 'Ketuk lagi untuk hapus' : 'Hapus'}
          </Button>
        ) : (
          <span />
        )}
        <Button disabled={save.isPending}>
          {save.isPending && <Loader2 className='animate-spin' />}
          Simpan
        </Button>
      </div>
    </form>
  )
}
