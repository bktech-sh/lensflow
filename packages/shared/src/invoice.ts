import { z } from 'zod'

/** Kapan galeri klien dibuka: tidak digerbang, setelah ada pembayaran (DP), atau setelah lunas. */
export const lockUntil = z.enum(['none', 'dp', 'paid'])
export type LockUntil = z.infer<typeof lockUntil>

export const invoiceItem = z.object({
  label: z.string().trim().min(1, 'Isi nama tagihan.').max(100),
  amount: z.number().int().min(0).max(1_000_000_000),
})
export type InvoiceItem = z.infer<typeof invoiceItem>

export const invoiceInput = z.object({
  items: z.array(invoiceItem).min(1, 'Tambahkan minimal satu baris.').max(20),
  paid: z.number().int().min(0).max(2_000_000_000),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  note: z.string().trim().max(500),
  lockUntil,
})
export type InvoiceInput = z.infer<typeof invoiceInput>

export const invoiceStatus = z.enum(['unpaid', 'dp', 'paid'])
export type InvoiceStatus = z.infer<typeof invoiceStatus>

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = { unpaid: 'Belum bayar', dp: 'DP', paid: 'Lunas' }

export const invoiceTotal = (items: InvoiceItem[]) => items.reduce((n, i) => n + i.amount, 0)

export function statusOf(total: number, paid: number): InvoiceStatus {
  if (paid >= total) return 'paid'
  return paid > 0 ? 'dp' : 'unpaid'
}

/** Apakah galeri masih tertahan menunggu pembayaran. */
export function paymentLocked(until: LockUntil, total: number, paid: number): boolean {
  if (until === 'none') return false
  const status = statusOf(total, paid)
  return until === 'paid' ? status !== 'paid' : status === 'unpaid'
}

export const invoiceNumber = (year: number, seq: number) => `INV-${year}-${String(seq).padStart(3, '0')}`

export const formatRupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`

/** Satu rekening bank atau e-wallet studio. */
export const paymentAccount = z.object({
  bank: z.string().trim().min(1, 'Isi nama bank atau e-wallet.').max(40),
  number: z.string().trim().min(3, 'Isi nomor rekening.').max(40),
  holder: z.string().trim().max(80),
})
export type PaymentAccount = z.infer<typeof paymentAccount>
export const MAX_PAYMENT_ACCOUNTS = 5

const invoiceBase = z.object({
  number: z.string(),
  items: z.array(invoiceItem),
  total: z.number(),
  paid: z.number(),
  status: invoiceStatus,
  dueDate: z.string().nullable(),
  note: z.string(),
  createdAt: z.string(),
})

/** Invoice yang dilihat studio pemilik. */
export const ownerInvoice = invoiceBase.extend({ token: z.string(), lockUntil, locked: z.boolean() })
export type OwnerInvoice = z.infer<typeof ownerInvoice>
export const ownerInvoiceResponse = z.object({ invoice: ownerInvoice.nullable() })

/** Invoice yang dibuka lewat link. */
export const publicInvoice = invoiceBase.extend({
  title: z.string(),
  clientName: z.string().nullable(),
  studio: z.string(),
  logo: z.string().nullable(),
  color: z.string().nullable(),
  payment: z.object({ accounts: z.array(paymentAccount), qris: z.string().nullable() }),
  /** Token galeri; null bila galeri belum bisa dibuka. */
  gallery: z.string().nullable(),
  locked: z.boolean(),
})
export type PublicInvoice = z.infer<typeof publicInvoice>

export const paymentAccountsInput = z.object({ accounts: z.array(paymentAccount).max(MAX_PAYMENT_ACCOUNTS) })
export const paymentSettings = z.object({ accounts: z.array(paymentAccount), qris: z.string().nullable() })
export type PaymentSettings = z.infer<typeof paymentSettings>
