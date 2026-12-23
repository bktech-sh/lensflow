import { describe, expect, it } from 'vitest'
import { invoiceUrl, invoiceWhatsapp, longDate, toAmount } from './format'

describe('format invoice', () => {
  it('membaca angka dari ketikan bebas dan membatasinya', () => {
    expect([toAmount('Rp 1.500.000'), toAmount(''), toAmount('99999999999')]).toEqual([1500000, 0, 1000000000])
  })
  it('membuat link dan pesan WhatsApp', () => {
    const link = invoiceUrl('https://m.test/', 'abc')
    expect(link).toBe('https://m.test/i/abc')
    expect(decodeURIComponent(invoiceWhatsapp('INV-1', 'Wisuda', link, '628'))).toContain('https://wa.me/628?text=Halo, ini invoice INV-1')
  })
  it('tanggal tidak bergeser', () => {
    expect(longDate('2027-01-10')).toBe('10 Januari 2027')
  })
})
