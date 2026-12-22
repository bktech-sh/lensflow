import { useQuery } from '@tanstack/react-query'
import { quotaCheck, studioUsage, usageLine, type StudioUsage } from '@memora/shared'
import { api } from '@/lib/api'

export function useUsage() {
  return useQuery({
    queryKey: ['usage'],
    queryFn: () => api('/api/galleries/usage', { schema: studioUsage }),
  })
}

/** Apakah satu galeri lagi (dengan sekian foto) muat di paket? null bila muat. Memakai aturan yang sama dengan server. */
export function denialFor(u: StudioUsage, addingPhotos: number) {
  return quotaCheck(u.plan, u.used, addingPhotos)
}

export function UsageNote() {
  const { data } = useUsage()
  if (!data) return null
  const full = denialFor(data, 0)
  return (
    <p className={full ? 'text-sm text-warning' : 'text-sm text-muted-foreground'} role='status'>
      {usageLine(data)}
      {full && ' · batas tercapai'}
    </p>
  )
}
