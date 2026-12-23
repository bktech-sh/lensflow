import { describe, expect, it } from 'vitest'
import { galleryListItem } from '@memora/shared'
import { featured, greeting, summarize } from './summary'

const make = (id: string, over: object = {}) =>
  galleryListItem.parse({ id, title: id, status: 'ready', createdAt: `2026-12-0${id}T00:00:00Z`, total: 3, ready: 3, failed: 0, accessClosed: false, selectedCount: 0, submittedAt: null, changedSinceSubmit: false, ...over })

describe('ringkasan dashboard', () => {
  const list = [make('3'), make('2', { submittedAt: '2026-12-05T00:00:00Z', selectedCount: 2, cover: 0 }), make('1', { accessClosed: true })]
  it('menghitung yang diterima dan yang menunggu klien', () => {
    expect(summarize(list)).toEqual({ galleries: 3, photos: 9, received: 1, waiting: 1 })
  })
  it('banner mendahulukan pilihan klien yang sudah masuk', () => {
    expect(featured(list)?.id).toBe('2')
    expect(featured([make('1')])?.id).toBe('1')
    expect(featured([])).toBeUndefined()
  })
  it('salam mengikuti jam', () => {
    expect([8, 12, 17, 22].map(greeting)).toEqual(['Selamat pagi', 'Selamat siang', 'Selamat sore', 'Selamat malam'])
  })
  it('API lama tanpa sampul tetap terbaca', () => {
    expect(make('4').cover).toBeNull()
  })
})
