import { describe, expect, it } from 'vitest'
import { setLang } from './i18n'
import { longDate } from '../invoices/format'

describe('bahasa halaman klien', () => {
  it('tanggal mengikuti bahasa', () => {
    expect(longDate('2027-01-10')).toBe('10 Januari 2027')
    expect(longDate('2027-01-10', 'en-GB')).toBe('10 January 2027')
  })
  it('memilih bahasa tidak gagal tanpa penyimpanan', () => {
    expect(() => setLang('en')).not.toThrow()
  })
})
