import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { explainEmail } from './email-errors'
import { requestEmailLink } from './session'

/** Minta link ke email, untuk daftar maupun atur ulang kata sandi. */
export function EmailLinkForm({ action, guard }: { action: string; guard?: () => boolean }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (guard && !guard()) return
    setBusy(true)
    setError(null)
    try {
      await requestEmailLink(email)
      setSentTo(email)
    } catch (err) {
      setError(explainEmail(err))
    }
    setBusy(false)
  }

  if (sentTo) {
    return (
      <p role='status' className='rounded-md border bg-muted p-3 text-sm'>
        Cek email <strong className='break-all'>{sentTo}</strong>. Link berlaku 30 menit; lihat juga folder spam.
      </p>
    )
  }
  return (
    <form onSubmit={submit} className='grid gap-3'>
      <div className='grid gap-1.5'>
        <Label htmlFor='email'>Email</Label>
        <Input id='email' type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <Button type='submit' disabled={busy}>
        {busy && <Loader2 className='animate-spin' />} {action}
      </Button>
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
    </form>
  )
}

export function Divider() {
  return (
    <div className='flex items-center gap-3 text-xs text-muted-foreground'>
      <span className='h-px flex-1 bg-border' /> atau <span className='h-px flex-1 bg-border' />
    </div>
  )
}
