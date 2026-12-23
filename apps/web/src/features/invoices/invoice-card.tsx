import { useEffect, useRef, useState } from 'react'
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
import { useIsMobile } from '@/hooks/use-mobile'
import { useVisualViewport } from '@/hooks/use-visual-viewport'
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
  const mobile = useIsMobile()
  const viewport = useVisualViewport(editing && mobile)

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
        {/* HP: layar penuh setinggi area yang terlihat, supaya tombol Simpan tetap di atas keyboard. */}
        <DialogContent
          className='top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 md:top-[50%] md:left-[50%] md:h-auto md:max-h-[90svh] md:max-w-md md:translate-x-[-50%] md:translate-y-[-50%] md:rounded-lg md:border'
          style={viewport ? { height: viewport.height, top: viewport.top } : undefined}
          // Di HP keyboard tidak langsung muncul; pengguna melihat isi formulir dulu.
          onOpenAutoFocus={(e) => mobile && e.preventDefault()}
          // Ketukan di luar tidak boleh membuang isian.
          onInteractOutside={(e) => e.preventDefault()}
        >
          <div className='grid shrink-0 grid-cols-1 gap-1 border-b px-4 py-3 pe-12 md:px-6 md:py-4'>
            <DialogTitle>{invoice ? `Ubah ${invoice.number}` : 'Buat invoice'}</DialogTitle>
            <DialogDescription className='truncate'>{title}</DialogDescription>
          </div>
          {editing && (
            <InvoiceForm
              path={path}
              initial={invoice}
              keyboardHeight={viewport?.height}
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

/** Kolom isian setinggi 44 px di HP supaya mudah diketuk. */
const FIELD = 'h-11 md:h-9'

function InvoiceForm({ path, initial, onSaved, onRemove, removing, keyboardHeight }: {
  keyboardHeight: number | undefined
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
  const [missing, setMissing] = useState<number | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const addedRow = useRef<number | null>(null)

  // Keyboard muncul atau hilang: kolom yang sedang diisi digeser ke tengah area yang terlihat.
  useEffect(() => {
    const el = document.activeElement
    if (keyboardHeight && el instanceof HTMLElement && formRef.current?.contains(el)) el.scrollIntoView({ block: 'center' })
  }, [keyboardHeight])

  useEffect(() => {
    if (addedRow.current === null) return
    formRef.current?.querySelector<HTMLInputElement>(`[data-row='${addedRow.current}']`)?.focus()
    addedRow.current = null
  }, [items.length])

  /** Tombol "Next" di keyboard pindah ke kolom berikutnya, bukan langsung menyimpan. */
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    const fields = [...(formRef.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [])]
    const next = fields[fields.indexOf(e.target) + 1]
    if (next) next.focus()
    else e.target.blur()
  }

  const total = invoiceTotal(items)
  const status = statusOf(total, paid)
  const patch = (id: number, next: Partial<{ label: string; amount: number }>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...next } : i)))

  const save = useMutation({
    mutationFn: () => {
      const body: InvoiceInput = { items: items.map(({ label, amount }) => ({ label: label.trim(), amount })), paid, dueDate: dueDate || null, note, lockUntil: lock }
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
      ref={formRef}
      className='flex min-h-0 flex-1 flex-col'
      onKeyDown={onEnter}
      onSubmit={(e) => {
        e.preventDefault()
        const empty = items.find((i) => !i.label.trim())
        setMissing(empty?.id ?? null)
        if (empty) formRef.current?.querySelector<HTMLInputElement>(`[data-row='${empty.id}']`)?.focus()
        else save.mutate()
      }}
    >
      {/* Hanya bisa digeser naik-turun: Safari di iPhone memberi beberapa kolom lebar bawaan yang melebihi layar. */}
      <div className='grid min-h-0 flex-1 touch-pan-y touch-pinch-zoom grid-cols-1 content-start gap-5 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 md:px-6'>
      <fieldset className='grid min-w-0 grid-cols-1 gap-3'>
        <legend className='mb-2 text-sm font-medium'>Tagihan</legend>
        {items.map((item, i) => (
          <div key={item.id} className='grid gap-2 md:grid-cols-[1fr_9rem_auto]'>
            <Input
              aria-label={`Nama tagihan ${i + 1}`}
              placeholder='Nama, mis. Paket foto'
              maxLength={100}
              value={item.label}
              data-field
              data-row={item.id}
              enterKeyHint='next'
              aria-invalid={missing === item.id && !item.label.trim()}
              onChange={(e) => patch(item.id, { label: e.target.value })}
              className={cn(FIELD, 'min-w-0')}
            />
            <div className='flex gap-2 md:contents'>
              <div className='relative min-w-0 flex-1'>
                <span className='pointer-events-none absolute inset-y-0 start-3 flex items-center text-sm text-muted-foreground'>Rp</span>
                <Input aria-label={`Harga ${i + 1}`} placeholder='0' inputMode='numeric' enterKeyHint='next' data-field value={rupiahText(item.amount)} onChange={(e) => patch(item.id, { amount: toAmount(e.target.value) })} className={cn(FIELD, 'ps-9 text-end tabular-nums')} />
              </div>
              {items.length > 1 && (
                <Button type='button' size='icon' variant='ghost' className='size-11 shrink-0 md:size-9' aria-label={`Hapus baris ${i + 1}`} onClick={() => setItems((l) => l.filter((x) => x.id !== item.id))}>
                  <Trash2 />
                </Button>
              )}
            </div>
            {missing === item.id && !item.label.trim() && <p role='alert' className='text-sm text-destructive md:col-span-3'>Isi nama tagihan ini.</p>}
          </div>
        ))}
        {items.length < 20 && (
          <Button
            type='button'
            variant='outline'
            className={cn(FIELD, 'border-dashed')}
            onClick={() => {
              const id = Math.max(...items.map((x) => x.id)) + 1
              addedRow.current = id
              setItems((l) => [...l, { id, label: '', amount: 0 }])
            }}
          >
            <Plus /> Tambah baris
          </Button>
        )}
      </fieldset>

      <div className='grid gap-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <label htmlFor='paid' className='text-sm font-medium'>
            Sudah dibayar
          </label>
          <Badge className={STATUS_CLASS[status]}>{INVOICE_STATUS_LABEL[status]}</Badge>
        </div>
        <div className='relative'>
          <span className='pointer-events-none absolute inset-y-0 start-3 flex items-center text-sm text-muted-foreground'>Rp</span>
          <Input id='paid' inputMode='numeric' enterKeyHint='next' data-field placeholder='0' value={rupiahText(paid)} onChange={(e) => setPaid(toAmount(e.target.value))} className={cn(FIELD, 'ps-9 tabular-nums')} />
        </div>
        {/* Nilai yang paling sering dipakai cukup diketuk, tanpa keyboard. */}
        <div className='grid grid-cols-3 gap-2'>
          {[
            { label: 'Belum', value: 0 },
            { label: 'DP 50%', value: Math.round(total / 2) },
            { label: 'Lunas', value: total },
          ].map((o) => (
            <Button key={o.label} type='button' variant='outline' aria-pressed={total > 0 && paid === o.value} className={cn(FIELD, total > 0 && paid === o.value && 'border-primary bg-primary/10 text-primary')} onClick={() => setPaid(o.value)}>
              {o.label}
            </Button>
          ))}
        </div>
      </div>

      <div className='grid gap-1.5'>
        <label htmlFor='due' className='text-sm font-medium'>
          Jatuh tempo (opsional)
        </label>
        <Input id='due' type='date' value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={cn(FIELD, 'w-full min-w-0 appearance-none')} />
      </div>

      <div className='grid gap-1.5'>
        <label htmlFor='note' className='text-sm font-medium'>
          Catatan (opsional)
        </label>
        <textarea id='note' rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className='rounded-md border border-input bg-transparent px-3 py-2 text-base md:text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring' />
      </div>

      <div className='grid gap-2 rounded-md border p-3'>
        <label className='flex min-h-11 items-center justify-between gap-3 text-sm font-medium md:min-h-0'>
          Tutup galeri sampai dibayar
          <input type='checkbox' className='size-5 accent-primary md:size-4' checked={lock !== 'none'} onChange={(e) => setLock(e.target.checked ? 'dp' : 'none')} />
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
                className={cn('min-h-11 rounded-md border px-3 py-2 text-sm outline-none md:min-h-0 focus-visible:ring-3 focus-visible:ring-ring', lock === o.value && 'border-primary bg-primary/10 font-medium text-primary')}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        <p className='text-sm text-muted-foreground'>{lock === 'none' ? 'Klien tetap bisa memilih foto.' : 'Sebelum itu klien tidak bisa melihat foto.'}</p>
      </div>

        {onRemove && (
          <Button type='button' variant='ghost' className={cn(FIELD, 'justify-self-start text-destructive hover:text-destructive')} disabled={removing} onClick={() => (confirming ? onRemove() : setConfirming(true))}>
            <Trash2 /> {confirming ? 'Ketuk lagi untuk hapus' : 'Hapus invoice'}
          </Button>
        )}
      </div>

      <div className='flex shrink-0 items-center justify-between gap-3 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6 md:pb-4'>
        <p className='grid leading-tight'>
          <span className='text-xs text-muted-foreground'>Total</span>
          <span className='text-lg font-semibold tabular-nums'>{formatRupiah(total)}</span>
        </p>
        <Button className='h-11 min-w-32 md:h-9 md:min-w-0' disabled={save.isPending}>
          {save.isPending && <Loader2 className='animate-spin' />}
          Simpan
        </Button>
      </div>
    </form>
  )
}
