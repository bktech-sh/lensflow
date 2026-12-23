import { describe, expect, it } from 'vitest'
import { galleryListItem } from '@memora/shared'
import { firstTab, greeting, inTab } from './summary'

const make = (id: string, over: object = {}) =>
  galleryListItem.parse({ id, title: id, status: 'ready', createdAt: '2026-12-01T00:00:00Z', total: 3, ready: 3, failed: 0, accessClosed: false, selectedCount: 0, submittedAt: null, changedSinceSubmit: false, ...over })

const sent = make('sent', { submittedAt: '2026-12-05T00:00:00Z', selectedCount: 2 })
const waiting = make('waiting')
const closed = make('closed', { accessClosed: true })
const processing = make('processing', { status: 'processing' })

describe('tab galeri', () => {
  it('memisahkan giliran fotografer dan giliran klien', () => {
    const list = [sent, waiting, closed, processing]
    expect(list.filter((g) => inTab(g, 'edit')).map((g) => g.id)).toEqual(['sent'])
    expect(list.filter((g) => inTab(g, 'waiting')).map((g) => g.id)).toEqual(['waiting'])
    expect(list.filter((g) => inTab(g, 'all'))).toHaveLength(4)
  })
  it('membuka tab pertama yang berisi', () => {
    expect(firstTab([waiting, sent])).toBe('edit')
    expect(firstTab([waiting])).toBe('waiting')
    expect(firstTab([closed])).toBe('all')
  })
  it('salam mengikuti jam', () => {
    expect([8, 12, 17, 22].map(greeting)).toEqual(['Selamat pagi', 'Selamat siang', 'Selamat sore', 'Selamat malam'])
  })
  it('API lama tanpa sampul dan token tetap terbaca', () => {
    expect(waiting.cover).toBeNull()
    expect(waiting.clientToken).toBeNull()
  })
})
