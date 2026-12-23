import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** Ubah batas jumlah foto yang boleh dipilih klien. Kosong berarti tanpa batas. */
export function MaxSelect({ galleryId, value, picked }: { galleryId: string; value: number | null; picked: number }) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? (value === null ? '' : String(value))
  const next = text === '' ? null : Number(text)
  const tooLow = next !== null && next < Math.max(1, picked)

  const save = useMutation({
    mutationFn: () => api(`/api/galleries/${encodeURIComponent(galleryId)}/max`, { method: 'PATCH', body: { maxSelect: next } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['gallery', galleryId] })
      await qc.invalidateQueries({ queryKey: ['galleries'] })
      setDraft(null)
      toast.success('Batas pilihan disimpan.')
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  if (draft === null) {
    return (
      <div className='flex items-end justify-between gap-3'>
        <p className='text-sm text-muted-foreground tabular-nums'>
          <span className='font-serif text-3xl font-semibold text-foreground lining-nums'>{picked}</span>
          {value !== null && ` / ${value}`} foto dipilih
        </p>
        <Button type='button' variant='ghost' size='sm' onClick={() => setDraft(value === null ? '' : String(value))}>
          Ubah batas
        </Button>
      </div>
    )
  }

  return (
    <form
      className='grid gap-1.5'
      onSubmit={(e) => {
        e.preventDefault()
        if (next === value) setDraft(null)
        else if (!tooLow) save.mutate()
      }}
    >
      <label htmlFor='max-select' className='text-sm font-medium'>
        Batas pilihan
      </label>
      <div className='flex gap-2'>
        <Input id='max-select' autoFocus inputMode='numeric' maxLength={4} placeholder='Tanpa batas' aria-invalid={tooLow} value={text} onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))} className='tabular-nums' />
        <Button variant='outline' disabled={tooLow || save.isPending}>
          {save.isPending && <Loader2 className='animate-spin' />}
          Simpan
        </Button>
        <Button type='button' variant='ghost' onClick={() => setDraft(null)}>
          Batal
        </Button>
      </div>
      {tooLow && <p className='text-sm text-destructive'>{picked > 0 ? `Klien sudah memilih ${picked} foto.` : 'Minimal 1.'}</p>}
    </form>
  )
}
