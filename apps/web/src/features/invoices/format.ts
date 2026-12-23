import { type InvoiceStatus } from '@memora/shared'

export const STATUS_CLASS: Record<InvoiceStatus, string> = {
  unpaid: 'bg-warning/15 text-warning',
  dp: 'bg-primary/10 text-primary',
  paid: 'bg-success/15 text-success',
}

/** "2027-01-10" → "10 Januari 2027", tanpa digeser zona waktu. */
export const longDate = (ymd: string, locale = 'id-ID') =>
  new Date(`${ymd.slice(0, 10)}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })

/** Angka rupiah dari ketikan bebas. */
export const toAmount = (text: string) => Math.min(Number(text.replace(/\D/g, '') || 0), 1_000_000_000)

export const invoiceUrl = (origin: string, token: string) => `${origin.replace(/\/$/, '')}/i/${token}`

export function invoiceWhatsapp(number: string, title: string, link: string, phone = '') {
  const text = `Halo, ini invoice ${number} untuk "${title}". Rincian dan cara bayarnya ada di sini:\n${link}`
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}
