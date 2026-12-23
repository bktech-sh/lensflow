import { describe, expect, it } from 'vitest'
import type { GalleryDetail } from '@memora/shared'
import { clientUrl, selectedFileNames, selectionSummary, whatsappUrl } from './share'

type P = GalleryDetail['photos'][number]
const photo = (position: number, name: string | null, selected: boolean): P => ({ position, name, status: 'ready', error: null, width: 1, height: 1, selected })

describe('clientUrl', () => {
  it('menyambung origin dan token tanpa garis miring ganda', () => {
    expect(clientUrl('https://app.example.com/', 'abc')).toBe('https://app.example.com/s/abc')
  })
})

describe('whatsappUrl', () => {
  it('menyandikan pesan dan memuat link utuh', () => {
    const url = whatsappUrl('Wedding & Cila', 'https://x.test/s/t?a=1&b=2')
    expect(url.startsWith('https://wa.me/?text=')).toBe(true)
    const text = decodeURIComponent(url.slice('https://wa.me/?text='.length))
    expect(text).toContain('Wedding & Cila')
    expect(text).toContain('https://x.test/s/t?a=1&b=2')
    expect(url).not.toContain(' ')
  })
})

describe('selectedFileNames', () => {
  it('hanya foto terpilih, terurut posisi, satu per baris', () => {
    const photos = [photo(3, 'IMG_3.jpg', true), photo(0, 'IMG_0.jpg', true), photo(1, 'IMG_1.jpg', false), photo(2, null, true)]
    expect(selectedFileNames(photos)).toBe('IMG_0.jpg\nIMG_3.jpg')
  })
  it('kosong bila tidak ada pilihan', () => {
    expect(selectedFileNames([photo(0, 'a.jpg', false)])).toBe('')
  })
  it('tidak mengubah urutan array asli', () => {
    const photos = [photo(2, 'b.jpg', true), photo(1, 'a.jpg', true)]
    selectedFileNames(photos)
    expect(photos.map((p) => p.position)).toEqual([2, 1])
  })
})

describe('selectionSummary', () => {
  it('membedakan belum memilih, belum kirim, terkirim, dan diubah setelah kirim', () => {
    expect(selectionSummary({ submittedAt: null, changedSinceSubmit: false }, 0)).toMatch(/belum memilih/)
    expect(selectionSummary({ submittedAt: null, changedSinceSubmit: false }, 3)).toMatch(/belum menekan Kirim/)
    expect(selectionSummary({ submittedAt: 'x', changedSinceSubmit: false }, 3)).toMatch(/sudah mengirim 3/)
    expect(selectionSummary({ submittedAt: 'x', changedSinceSubmit: true }, 4)).toMatch(/mengubah pilihan/)
  })
})

describe('whatsappUrl dengan nomor', () => {
  it('langsung menuju nomor klien, tanpa nomor tetap seperti semula', () => {
    expect(whatsappUrl('A', 'https://x/s/1', '6281234567890').startsWith('https://wa.me/6281234567890?text=')).toBe(true)
    expect(whatsappUrl('A', 'https://x/s/1').startsWith('https://wa.me/?text=')).toBe(true)
  })
})
