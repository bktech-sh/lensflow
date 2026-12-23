import { Link } from '@tanstack/react-router'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useClients } from './use-clients'

/** Radix Select tidak menerima value kosong, jadi "tanpa klien" diberi penanda. */
const NONE = 'none'

/** Pilihan klien untuk sebuah galeri. */
export function ClientSelect({ value, onChange, disabled }: { value: string | null; onChange: (id: string | null) => void; disabled?: boolean }) {
  const { data = [] } = useClients()
  return (
    <div className='grid gap-2'>
      <Label htmlFor='client' className='max-sm:sr-only'>
        Klien
      </Label>
      <Select value={value ?? NONE} disabled={disabled} onValueChange={(v) => onChange(v === NONE ? null : v)}>
        <SelectTrigger id='client' className='w-full bg-card data-[size=default]:h-11'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position='popper'>
          <SelectItem value={NONE}>Tanpa klien</SelectItem>
          {data.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              <span className='truncate font-medium'>{c.name}</span>
              <span className='text-muted-foreground tabular-nums'>+{c.whatsapp}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Link to='/clients' className='text-sm text-muted-foreground underline underline-offset-4 max-sm:hidden'>
        Kelola klien
      </Link>
    </div>
  )
}
