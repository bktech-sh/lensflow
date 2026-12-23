import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { EllipsisVertical, MapPin, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { clientInput, type ClientInput, type StudioClient } from '@memora/shared'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useClients } from './use-clients'
import { WhatsappIcon } from '@/assets/whatsapp-icon'

const EMPTY: ClientInput = { name: '', location: '', whatsapp: '' }

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')

function ClientCard({ client: c, onEdit, onRemove }: { client: StudioClient; onEdit: () => void; onRemove: () => void }) {
  return (
    <li className='flex min-w-0 flex-col rounded-xl border bg-card p-4'>
      <div className='flex items-start gap-3'>
        <span className='grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary' aria-hidden>
          {initials(c.name)}
        </span>
        <div className='min-w-0 flex-1'>
          <p className='truncate font-medium'>{c.name}</p>
          <p className='flex items-center gap-1.5 text-sm text-muted-foreground'>
            <MapPin className='size-3.5 shrink-0' aria-hidden />
            <span className='truncate'>{c.location || 'Lokasi belum diisi'}</span>
          </p>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant='ghost' size='icon' className='-me-2 size-8' aria-label={`Menu ${c.name}`}>
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> Ubah
            </DropdownMenuItem>
            <DropdownMenuItem variant='destructive' onSelect={onRemove}>
              <Trash2 /> Hapus
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className='mt-1 ps-14 text-xs text-muted-foreground'>{c.galleries} galeri</p>
      <div className='mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm'>
        <span className='inline-flex items-center gap-1.5 tabular-nums'>
          <Phone className='size-3.5 text-muted-foreground' aria-hidden />+{c.whatsapp}
        </span>
        <Button asChild variant='outline' size='icon' className='size-9 rounded-full text-[#128C7E] dark:text-[#25D366]'>
          <a href={`https://wa.me/${c.whatsapp}`} target='_blank' rel='noopener noreferrer' aria-label={`Chat WhatsApp ${c.name}`} title='Chat WhatsApp'>
            <WhatsappIcon className='size-4.5' />
          </a>
        </Button>
      </div>
    </li>
  )
}

function ClientForm({ client, onDone }: { client: StudioClient | null; onDone: () => void }) {
  const qc = useQueryClient()
  const [form, setForm] = useState<ClientInput>(client ? { name: client.name, location: client.location, whatsapp: client.whatsapp } : EMPTY)
  const [tried, setTried] = useState(false)
  const parsed = clientInput.safeParse(form)
  const invalid = (field: string) => tried && !parsed.success && parsed.error.issues.some((i) => i.path[0] === field)

  const save = useMutation({
    mutationFn: () => api(client ? `/api/clients/${client.id}` : '/api/clients', { method: client ? 'PUT' : 'POST', body: form }),
    onSuccess: async () => {
      toast.success('Klien disimpan.')
      await qc.invalidateQueries({ queryKey: ['clients'] })
      await qc.invalidateQueries({ queryKey: ['gallery'] })
      onDone()
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const field = (key: keyof ClientInput, label: string, props: React.ComponentProps<typeof Input>, error: string) => (
    <div className='grid gap-2'>
      <Label htmlFor={key}>{label}</Label>
      <Input id={key} value={form[key] ?? ''} aria-invalid={invalid(key)} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
      {invalid(key) && <p className='text-sm text-destructive'>{error}</p>}
    </div>
  )

  return (
    <form
      className='grid gap-4'
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (parsed.success) save.mutate()
      }}
    >
      {field('name', 'Nama', { maxLength: 120, autoComplete: 'off' }, 'Isi nama klien.')}
      {field('location', 'Lokasi foto', { maxLength: 200, autoComplete: 'off' }, 'Maksimal 200 huruf.')}
      {field('whatsapp', 'Nomor WhatsApp', { type: 'tel', inputMode: 'tel', placeholder: '0812 3456 7890', maxLength: 32, autoComplete: 'off' }, 'Nomor tidak valid. Contoh: 081234567890.')}
      <Button type='submit' disabled={save.isPending}>
        Simpan
      </Button>
    </form>
  )
}

export function ClientsPage() {
  const qc = useQueryClient()
  const { data, error, isPending, refetch } = useClients()
  const [editing, setEditing] = useState<StudioClient | 'new' | null>(null)
  const [removing, setRemoving] = useState<StudioClient | null>(null)
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const shown = data?.filter((c) => [c.name, c.location, c.whatsapp].some((v) => v.toLowerCase().includes(needle))) ?? []
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/clients/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Klien dihapus.')
      setRemoving(null)
      await qc.invalidateQueries({ queryKey: ['clients'] })
      await qc.invalidateQueries({ queryKey: ['gallery'] })
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  return (
    <>
      <Header fixed>
        <div className='relative w-full max-w-sm'>
          <Search className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' aria-hidden />
          <Input type='search' aria-label='Cari klien' placeholder='Cari klien…' value={query} onChange={(e) => setQuery(e.target.value)} className='rounded-full bg-card ps-9' />
        </div>
        <div className='ms-auto flex items-center gap-2'>
          <ThemeSwitch />
        </div>
      </Header>
      <Main>
        <div className='mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4'>
          <h2 className='font-serif text-3xl font-semibold tracking-tight'>
            Klien {data && <span className='align-middle font-sans text-sm font-normal text-muted-foreground tabular-nums'>{data.length}</span>}
          </h2>
          <Button className='rounded-full px-5' onClick={() => setEditing('new')}>
            <Plus /> Tambah klien
          </Button>
        </div>

        {isPending && <Skeleton className='h-32 w-full rounded-xl' />}
        {error && (
          <p className='text-sm text-muted-foreground'>
            {messageOf(error)}{' '}
            <button className='underline underline-offset-4' onClick={() => refetch()}>
              Coba lagi
            </button>
          </p>
        )}
        {data?.length === 0 && <p className='rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground'>Belum ada klien.</p>}
        {data && data.length > 0 && shown.length === 0 && <p className='text-sm text-muted-foreground'>Tidak ada klien yang cocok.</p>}
        {shown.length > 0 && (
          <ul className='grid grid-cols-1 gap-4 @xl/content:grid-cols-2 @4xl/content:grid-cols-3 @6xl/content:grid-cols-4'>
            {shown.map((c) => (
              <ClientCard key={c.id} client={c} onEdit={() => setEditing(c)} onRemove={() => setRemoving(c)} />
            ))}
          </ul>
        )}

        <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className='max-w-md'>
            <DialogTitle>{editing === 'new' ? 'Tambah klien' : 'Ubah klien'}</DialogTitle>
            <DialogDescription>Data ini hanya terlihat oleh studio Anda.</DialogDescription>
            {editing !== null && <ClientForm client={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
          </DialogContent>
        </Dialog>
        <ConfirmDialog
          open={removing !== null}
          onOpenChange={(o) => !o && setRemoving(null)}
          title={`Hapus ${removing?.name ?? ''}?`}
          desc='Data klien dihapus permanen. Galerinya tetap ada, hanya tidak lagi tertaut ke klien ini.'
          confirmText='Hapus'
          cancelBtnText='Batal'
          destructive
          isLoading={remove.isPending}
          handleConfirm={() => removing && remove.mutate(removing.id)}
        />
      </Main>
    </>
  )
}
