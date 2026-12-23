import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, QrCode, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { MAX_PAYMENT_ACCOUNTS, paymentAccountsInput, paymentSettings, type PaymentAccount, type PaymentSettings } from '@memora/shared'
import { api, apiBlob } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { shrinkImage } from '@/lib/shrink-image'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const KEY = ['studio-payment']

/** Info pembayaran dan QRIS studio; tampil di halaman invoice. */
export function PaymentFields() {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const { data } = useQuery({ queryKey: KEY, queryFn: () => api('/api/studio/payment', { schema: paymentSettings }) })
  const [draft, setDraft] = useState<PaymentAccount[] | null>(null)
  const accounts = draft ?? data?.accounts ?? []
  const change = (i: number, patch: Partial<PaymentAccount>) => setDraft(accounts.map((a, n) => (n === i ? { ...a, ...patch } : a)))
  const version = data?.qris ?? null

  const image = useQuery({ queryKey: ['studio-qris', version], queryFn: ({ signal }) => apiBlob('/api/studio/qris', signal), enabled: version !== null, staleTime: Infinity })
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!image.data || version === null) return setUrl(null)
    const u = URL.createObjectURL(image.data)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [image.data, version])

  const done = (next: PaymentSettings, message: string) => {
    qc.setQueryData(KEY, next)
    toast.success(message)
  }
  const fail = (e: Error) => toast.error(e.message || messageOf(e))
  const save = useMutation({
    mutationFn: () => {
      const body = paymentAccountsInput.safeParse({ accounts })
      if (!body.success) throw new Error(body.error.issues[0]?.message ?? 'Data rekening tidak valid.')
      return api('/api/studio/payment', { method: 'PUT', body: body.data, schema: paymentSettings })
    },
    onSuccess: (d) => {
      setDraft(null)
      done(d, 'Rekening disimpan.')
    },
    onError: fail,
  })
  const upload = useMutation({
    mutationFn: async (file: File) => api('/api/studio/qris', { method: 'PUT', body: await shrinkImage(file, 900, 'image/jpeg'), schema: paymentSettings }),
    onSuccess: (d) => done(d, 'QRIS disimpan.'),
    onError: fail,
  })
  const remove = useMutation({
    mutationFn: () => api('/api/studio/qris', { method: 'DELETE', schema: paymentSettings }),
    onSuccess: (d) => done(d, 'QRIS dihapus.'),
    onError: fail,
  })
  const busy = upload.isPending || remove.isPending

  return (
    <div className='grid gap-4'>
      <fieldset className='grid gap-3'>
        <legend className='mb-2 text-sm font-medium'>Rekening atau e-wallet</legend>
        {accounts.map((account, i) => (
          <div key={i} className='flex gap-2 rounded-lg border p-3'>
            <div className='grid min-w-0 flex-1 gap-2 sm:grid-cols-2'>
              <Input aria-label={`Bank atau e-wallet ${i + 1}`} placeholder='BCA, GoPay…' maxLength={40} value={account.bank} onChange={(e) => change(i, { bank: e.target.value })} />
              <Input aria-label={`Nomor rekening ${i + 1}`} placeholder='Nomor' inputMode='numeric' maxLength={40} value={account.number} onChange={(e) => change(i, { number: e.target.value })} className='tabular-nums' />
              <Input aria-label={`Atas nama ${i + 1}`} placeholder='Atas nama' maxLength={80} value={account.holder} onChange={(e) => change(i, { holder: e.target.value })} className='sm:col-span-2' />
            </div>
            <Button type='button' size='icon' variant='ghost' aria-label={`Hapus rekening ${i + 1}`} onClick={() => setDraft(accounts.filter((_, n) => n !== i))}>
              <Trash2 />
            </Button>
          </div>
        ))}
        <div className='flex flex-wrap gap-2'>
          {accounts.length < MAX_PAYMENT_ACCOUNTS && (
            <Button type='button' variant='outline' size='sm' className='rounded-full' disabled={!data} onClick={() => setDraft([...accounts, { bank: '', number: '', holder: '' }])}>
              <Plus /> Tambah rekening
            </Button>
          )}
          {draft !== null && (
            <Button type='button' size='sm' className='rounded-full px-5' disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending && <Loader2 className='animate-spin' />}
              Simpan
            </Button>
          )}
        </div>
      </fieldset>
      <div className='flex items-center gap-4'>
        <span className='grid size-24 shrink-0 place-items-center overflow-hidden rounded-md border bg-background'>
          {url ? <img src={url} alt='QRIS studio' className='size-full object-contain' /> : <QrCode className='size-7 text-muted-foreground' aria-hidden />}
        </span>
        <div>
          <p className='text-sm font-medium'>Gambar QRIS</p>
          <p className='text-sm text-muted-foreground'>PNG, JPG, atau WebP.</p>
          <div className='mt-2 flex flex-wrap gap-2'>
            <Button type='button' variant='outline' size='sm' className='rounded-full' disabled={busy || !data} onClick={() => input.current?.click()}>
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
          aria-label='Pilih gambar QRIS'
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) upload.mutate(file)
          }}
        />
      </div>
    </div>
  )
}
