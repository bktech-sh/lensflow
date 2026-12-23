import { useQuery } from '@tanstack/react-query'
import { authOptions } from '@memora/shared'
import { api } from '@/lib/api'

/** Pilihan publik dari API (apakah daftar terbuka dibuka). Bila gagal dimuat, dianggap tertutup. */
export function useAuthOptions() {
  const q = useQuery({
    queryKey: ['auth-options'],
    queryFn: () => api('/api/auth/options', { auth: false, schema: authOptions }),
    staleTime: 60_000,
    retry: 1,
  })
  return { openSignup: q.data?.openSignup === true, emailAuth: q.data?.emailAuth === true, loading: q.isPending }
}
