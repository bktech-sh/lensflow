import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Info, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { notificationSettings } from '@lensaflow/shared'
import { api, ApiError } from '@/lib/api'
import { messageOf } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { PasswordInput } from '@/components/password-input'
import { ThemeSwitch } from '@/components/theme-switch'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { changePassword, updateProfile } from '../auth/session'
import { notificationEmailOf, notificationFormSchema, passwordFormSchema, profileFormSchema, type NotificationForm, type PasswordForm, type ProfileForm } from './schemas'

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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profil</CardTitle>
        <CardDescription>Nama studio tampil di halaman yang dibuka klien.</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((d) => save.mutate(d))} className='grid max-w-md gap-4' noValidate>
            <FormItem>
              <FormLabel>Email</FormLabel>
              <Input value={user.email} disabled readOnly aria-describedby='email-note' />
              <FormDescription id='email-note'>Email diubah oleh admin LensaFlow.</FormDescription>
            </FormItem>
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
            <div>
              <Button disabled={!form.formState.isDirty || save.isPending}>
                {save.isPending && <Loader2 className='animate-spin' />}
                Simpan
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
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
  const enabled = form.watch('enabled')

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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifikasi</CardTitle>
        <CardDescription>Dapat email saat klien mengirim pilihan foto, tanpa perlu membuka dashboard.</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending && <Skeleton className='h-24 max-w-md' aria-busy />}
        {error && (
          <div className='flex max-w-md items-center gap-3 text-sm'>
            <span className='text-destructive'>{messageOf(error)}</span>
            <Button variant='outline' size='sm' onClick={() => refetch()}>
              Coba lagi
            </Button>
          </div>
        )}
        {data && (
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className='grid max-w-md gap-4' noValidate>
              {!data.available && (
                <Alert>
                  <Info />
                  <AlertDescription>Pengiriman email belum diaktifkan di server ini, jadi notifikasi belum terkirim. Pengaturanmu tetap tersimpan.</AlertDescription>
                </Alert>
              )}
              <FormField
                control={form.control}
                name='enabled'
                render={({ field }) => (
                  <FormItem className='flex items-center justify-between gap-4 rounded-lg border p-3'>
                    <div className='grid gap-0.5'>
                      <FormLabel htmlFor='notify-enabled'>Beri tahu lewat email</FormLabel>
                      <FormDescription>Satu email per perubahan pilihan, digabung bila klien mengubahnya berulang.</FormDescription>
                    </div>
                    <FormControl>
                      <Switch
                        id='notify-enabled'
                        checked={field.value}
                        onCheckedChange={(on) => {
                          field.onChange(on)
                          // Saran awal: email login. Hanya mengisi bila kolom masih kosong.
                          if (on && !form.getValues('email')) form.setValue('email', loginEmail, { shouldDirty: true })
                        }}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              {enabled && (
                <FormField
                  control={form.control}
                  name='email'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Kirim ke email</FormLabel>
                      <FormControl>
                        <Input type='email' autoComplete='email' placeholder='nama@studio.com' {...field} />
                      </FormControl>
                      <FormDescription>Isi dengan alamat milikmu. Email hanya memuat judul galeri, jumlah foto, dan tautan ke dashboard.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <div>
                <Button disabled={!form.formState.isDirty || save.isPending}>
                  {save.isPending && <Loader2 className='animate-spin' />}
                  Simpan
                </Button>
              </div>
            </form>
          </Form>
        )}
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const hasPassword = useAuthStore((s) => s.user?.hasPassword ?? false)
  const [done, setDone] = useState(false)
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  })
  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }: PasswordForm) => changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setDone(true)
      form.reset()
      toast.success('Kata sandi diganti.')
    },
    onError: (e) => {
      setDone(false)
      if (e instanceof ApiError && e.status === 403) form.setError('currentPassword', { message: 'Kata sandi saat ini salah.' })
      else if (e instanceof ApiError && e.status === 429) toast.error('Terlalu banyak percobaan. Coba lagi beberapa menit lagi.')
      else toast.error(messageOf(e))
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Kata sandi</CardTitle>
        <CardDescription>
          Setelah diganti, perangkat lain keluar otomatis. Perangkat ini tetap masuk. Akses di perangkat lain bisa bertahan sampai 15 menit.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!hasPassword ? (
          <Alert>
            <Info />
            <AlertDescription>Akun ini masuk lewat Google, jadi tidak punya kata sandi yang bisa diganti.</AlertDescription>
          </Alert>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit((d) => change.mutate(d))} className='grid max-w-md gap-4' noValidate>
              <FormField
                control={form.control}
                name='currentPassword'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kata sandi saat ini</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete='current-password' {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='newPassword'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Kata sandi baru</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete='new-password' {...field} />
                    </FormControl>
                    <FormDescription>Minimal 12 karakter.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='confirm'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ulangi kata sandi baru</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete='new-password' {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className='flex items-center gap-3'>
                <Button disabled={change.isPending}>
                  {change.isPending && <Loader2 className='animate-spin' />}
                  Ganti kata sandi
                </Button>
                {done && !form.formState.isDirty && (
                  <span role='status' className='text-sm text-muted-foreground'>
                    Kata sandi sudah diganti.
                  </span>
                )}
              </div>
            </form>
          </Form>
        )}
      </CardContent>
    </Card>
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
          <h2 className='text-2xl font-semibold tracking-tight'>Pengaturan</h2>
          <p className='text-muted-foreground'>Profil studio dan keamanan akun.</p>
        </div>
        <div className='grid gap-6 lg:max-w-3xl'>
          <ProfileCard />
          <NotificationCard />
          <PasswordCard />
        </div>
      </Main>
    </>
  )
}
