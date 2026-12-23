import { clientGalleryView, selectionResult } from '@memora/shared'
import { api, apiUrl } from '@/lib/api'

const base = (token: string) => `/api/s/${encodeURIComponent(token)}`

export const fetchView = (token: string, signal?: AbortSignal) =>
  api(base(token), { auth: false, schema: clientGalleryView, ...(signal ? { signal } : {}) })

export const saveSelection = (token: string, selected: number[]) =>
  api(`${base(token)}/selection`, { method: 'PUT', body: { selected }, auth: false, schema: selectionResult })

export const submitSelection = (token: string) => api(`${base(token)}/submit`, { method: 'POST', auth: false, schema: selectionResult })

export const imageUrl = (token: string, n: number, size: 'thumb' | 'full') => apiUrl(`${base(token)}/img/${n}/${size}`)

/** Versi di URL membuat browser mengambil ulang saat logo diganti. */
export const logoUrl = (token: string, version: string) => apiUrl(`${base(token)}/logo?v=${encodeURIComponent(version)}`)
