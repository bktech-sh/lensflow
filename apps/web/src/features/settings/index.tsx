import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Info, Loader2, LogOut, Store, UserRound, Wallet, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { notificationSettings } from '@memora/shared'
import { api } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { SignOutDialog } from '@/components/sign-out-dialog'
import { ThemeSwitch } from '@/components/theme-switch'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { updateProfile } from '../auth/session'
import { useUsage } from '../galleries/usage'
import { ColorField } from './color-field'
import { LogoField } from './logo-field'
import { PaymentFields } from './payment-fields'
import { notificationEmailOf, notificationFormSchema, profileFormSchema, type NotificationForm, type ProfileForm } from './schemas'

/** Satu kelompok pengaturan: ikon, judul, satu kalimat penjelas, isi. */
function Section({ icon: Icon, title, hint, action, children }: { icon: LucideIcon; title: string; hint: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className='rounded-xl border bg-card p-4 sm:p-5'>
      <div className='flex items-center gap-3'>
        <span className='grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary'>
          <Icon className='size-5' aria-hidden />
        </span>
        <div className='min-w-0 flex-1'>
          <h3 className='font-serif text-xl leading-tight font-semibold'>{title}</h3>
          <p className='text-sm break-words text-muted-foreground'>{hint}</p>
        </div>
        {action}
      </div>
      {children && <div className='mt-4 border-t pt-4'>{children}</div>}
    </section>
  )
}

function ProfileCard() {
  const user = useAuthStore((s) => s.user)!
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { name: user.name ?? '', studioName: user.studioName },
  })
  const save = useMutation({
    mutationFn: updateProfile,
    onSuccess: (u) => {
      toast.success('Profil disimpan.')
      form.reset({ name: u.name ?? '', studioName: u.studioName })
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const studio = form.watch('studioName')

  return (
    <Section icon={Store} title='Studio' hint={`Klien melihat nama "${studio || '…'}" di galeri.`}>
      <div className='mb-4 border-b pb-4'>
        <LogoField />
      </div>
      <div className='mb-4 border-b pb-4'>
        <ColorField />
      </div>
      <Form {...form}>
        <form onSubmit={form.handleSubmit((d) => save.mutate(d))} className='grid gap-4' noValidate>
          <div className='grid items-start gap-4 sm:grid-cols-2'>
            <FormField
              control={form.control}
              name='studioName'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nama studio</FormLabel>
                  <FormControl>
                    <Input autoComplete='organization' {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='name'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nama kamu</FormLabel>
                  <FormControl>
                    <Input autoComplete='name' {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          {form.formState.isDirty && (
            <div>
              <Button className='rounded-full px-5' disabled={save.isPending}>
                {save.isPending && <Loader2 className='animate-spin' />}
                Simpan
              </Button>
            </div>
          )}
        </form>
      </Form>
    </Section>
  )
}

function NotificationCard() {
  const loginEmail = useAuthStore((s) => s.user?.email ?? '')
  const qc = useQueryClient()
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['notification-settings'],
    queryFn: () => api('/api/settings/notifications', { schema: notificationSettings }),
  })
  const form = useForm<NotificationForm>({
    resolver: zodResolver(notificationFormSchema),
    defaultValues: { enabled: false, email: '' },
  })
  // Isi form dari server sekali data tiba. Setelah itu form milik pengguna sampai disimpan.
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined)
  if (data && loadedFor !== data.email) {
    setLoadedFor(data.email)
    form.reset({ enabled: data.email !== null, email: data.email ?? '' })
  }

  const save = useMutation({
    mutationFn: (v: NotificationForm) => api('/api/settings/notifications', { method: 'PUT', body: { email: notificationEmailOf(v) }, schema: notificationSettings }),
    onSuccess: (s) => {
      qc.setQueryData(['notification-settings'], s)
      setLoadedFor(s.email)
      form.reset({ enabled: s.email !== null, email: s.email ?? '' })
      toast.success(s.email ? 'Notifikasi diaktifkan.' : 'Notifikasi dimatikan.')
    },
    onError: (e) => toast.error(messageOf(e)),
  })

  const on = data ? data.email !== null : false
  const hint = !data ? 'Email saat klien mengirim pilihan foto.' : on ? `Aktif: kami email ${data.email} saat klien mengirim pilihan.` : 'Mati: nyalakan agar dapat email saat klien mengirim pilihan.'
  // Sakelar langsung tersimpan; awalnya memakai email login.
  const toggle = (next: boolean) => save.mutate({ enabled: next, email: next ? loginEmail : '' })

  return (
    <Section
      icon={Bell}
      title='Notifikasi email'
      hint={hint}
      action={data && <Switch aria-label='Notifikasi email' checked={save.isPending ? save.variables.enabled : on} disabled={save.isPending} onCheckedChange={toggle} />}
    >
      {isPending ? (
        <Skeleton className='h-10 w-full' aria-busy />
      ) : error ? (
        <div className='flex items-center gap-3 text-sm'>
          <span className='text-destructive'>{messageOf(error)}</span>
          <Button variant='outline' size='sm' onClick={() => refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : on || !data.available ? (
        <div className='grid gap-4'>
          {!data.available && (
            <Alert>
              <Info />
              <AlertDescription>Pengiriman email belum diaktifkan di server ini, jadi notifikasi belum terkirim. Pengaturanmu tetap tersimpan.</AlertDescription>
            </Alert>
          )}
          {on && (
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
                <FormField
                  control={form.control}
                  name='email'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Kirim ke email lain</FormLabel>
                      <div className='flex flex-wrap gap-2'>
                        <FormControl>
                          <Input type='email' autoComplete='email' placeholder='nama@studio.com' className='min-w-0 flex-1' {...field} />
                        </FormControl>
                        {form.formState.isDirty && (
                          <Button className='rounded-full px-5' disabled={save.isPending}>
                            {save.isPending && <Loader2 className='animate-spin' />}
                            Simpan
                          </Button>
                        )}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </form>
            </Form>
          )}
        </div>
      ) : null}
    </Section>
  )
}

function AccountCard() {
  const email = useAuthStore((s) => s.user?.email ?? '')
  const usage = useUsage().data
  const [leaving, setLeaving] = useState(false)
  const of = (used: number, max: number | null, unit: string) => (max === null ? `${used} ${unit}` : `${used} dari ${max} ${unit}`)

  return (
    <Section
      icon={UserRound}
      title='Akun'
      hint={email}
      action={
        <Button variant='outline' className='rounded-full' onClick={() => setLeaving(true)}>
          <LogOut /> Keluar
        </Button>
      }
    >
      {usage && (
        <dl className='grid grid-cols-3 gap-3'>
          {[
            ['Paket', usage.planName],
            ['Galeri', of(usage.used.galleries, usage.limits.maxGalleries, '')],
            ['Foto', of(usage.used.photos, usage.limits.maxPhotos, '')],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className='text-sm text-muted-foreground'>{label}</dt>
              <dd className='font-medium tabular-nums'>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <SignOutDialog open={leaving} onOpenChange={setLeaving} />
    </Section>
  )
}

export function SettingsPage() {
  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-2'>
          <ThemeSwitch />
        </div>
      </Header>
      <Main>
        <div className='mb-6'>
          <h2 className='font-serif text-3xl font-semibold tracking-tight'>Pengaturan</h2>
        </div>
        <div className='grid max-w-2xl gap-4'>
          <ProfileCard />
          <Section icon={Wallet} title='Pembayaran' hint='Tampil di invoice untuk klien.'>
            <PaymentFields />
          </Section>
          <NotificationCard />
          <AccountCard />
        </div>
      </Main>
    </>
  )
}
