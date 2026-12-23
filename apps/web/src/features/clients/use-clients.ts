import { useQuery } from '@tanstack/react-query'
import { studioClient } from '@memora/shared'
import { api } from '@/lib/api'

export function useClients() {
  return useQuery({ queryKey: ['clients'], queryFn: () => api('/api/clients', { schema: studioClient.array() }) })
}
