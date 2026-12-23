import { useQuery } from '@tanstack/react-query'
import { ownerInvoiceResponse } from '@memora/shared'
import { api } from '@/lib/api'

export const invoiceKey = (galleryId: string) => ['invoice', galleryId]
export const invoicePath = (galleryId: string) => `/api/invoices/${encodeURIComponent(galleryId)}`

export const useInvoice = (galleryId: string) =>
  useQuery({ queryKey: invoiceKey(galleryId), queryFn: () => api(invoicePath(galleryId), { schema: ownerInvoiceResponse }) })
