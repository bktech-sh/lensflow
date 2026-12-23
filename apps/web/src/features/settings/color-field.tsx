import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { studioLogo } from '@memora/shared'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/** Warna siap pakai. `null` = plum bawaan Memora. */
const PRESETS: { name: string; color: string | null }[] = [
  { name: 'Plum (bawaan)', color: null },
  { name: 'Biru', color: '#1d4ed8' },
  { name: 'Tosca', color: '#0f766e' },
  { name: 'Zaitun', color: '#4d7c0f' },
  { name: 'Terakota', color: '#b45309' },
  { name: 'Merah', color: '#be123c' },
  { name: 'Ungu', color: '#6d28d9' },
  { name: 'Arang', color: '#1f2937' },
]
const DEFAULT = '#6d294f'

export function ColorField() {
  const qc = useQueryClient()
  const studio = useQuery({ queryKey: ['studio-logo'], queryFn: () => api('/api/studio', { schema: studioLogo }) })
  const color = studio.data?.color ?? null
  const [draft, setDraft] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: (next: string | null) => api('/api/studio/color', { method: 'PUT', body: { color: next }, schema: studioLogo }),
    onSuccess: (d) => {
      qc.setQueryData(['studio-logo'], d)
      setDraft(null)
      toast.success('Warna tema disimpan.')
    },
    onError: (e) => toast.error(messageOf(e)),
  })
  const busy = studio.isPending || save.isPending
  const custom = color !== null && !PRESETS.some((p) => p.color === color)

  return (
    <div>
      <p className='text-sm font-medium'>Warna tema</p>
      <p className='text-sm text-muted-foreground'>Dipakai di dashboard dan galeri klien.</p>
      <div className='mt-3 flex flex-wrap items-center gap-2'>
        {PRESETS.map((p) => (
          <button
            key={p.name}
            type='button'
            title={p.name}
            aria-label={p.name}
            aria-pressed={color === p.color}
            disabled={busy}
            onClick={() => save.mutate(p.color)}
            className='grid size-9 place-items-center rounded-full border text-white outline-none focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2 aria-pressed:ring-offset-card'
            style={{ backgroundColor: p.color ?? DEFAULT }}
          >
            {color === p.color && <Check className='size-4' aria-hidden />}
          </button>
        ))}
        <label className={cn('ms-1 flex items-center gap-2 text-sm', busy && 'opacity-50')}>
          <input
            type='color'
            className={cn('size-9 cursor-pointer rounded-full border bg-card p-1', custom && 'ring-2 ring-foreground ring-offset-2 ring-offset-card')}
            value={draft ?? color ?? DEFAULT}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
          />
          Warna lain
        </label>
        {draft !== null && draft !== color && (
          <Button type='button' variant='outline' size='sm' className='rounded-full' disabled={busy} onClick={() => save.mutate(draft)}>
            {save.isPending && <Loader2 className='animate-spin' />}
            Pakai warna ini
          </Button>
        )}
      </div>
    </div>
  )
}
