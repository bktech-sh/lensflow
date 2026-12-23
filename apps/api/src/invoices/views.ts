import { invoiceNumber, invoiceTotal, statusOf } from '@memora/shared'
import type { InvoiceRow } from '../galleries/store.js'

/** Bagian invoice yang sama untuk studio dan klien. */
export function invoiceView(v: InvoiceRow) {
  const total = invoiceTotal(v.items)
  return {
    number: invoiceNumber(v.year, v.seq),
    items: v.items,
    total,
    paid: v.paid,
    status: statusOf(total, v.paid),
    dueDate: v.dueDate,
    note: v.note,
    createdAt: v.createdAt.toISOString(),
  }
}
