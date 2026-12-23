import { type GalleryListItem } from '@memora/shared'

export const TABS = [
  { id: 'edit', label: 'Perlu diedit', empty: 'Belum ada pilihan klien yang masuk.' },
  { id: 'waiting', label: 'Menunggu klien', empty: 'Tidak ada klien yang sedang ditunggu.' },
  { id: 'all', label: 'Semua', empty: 'Belum ada galeri.' },
] as const
export type TabId = (typeof TABS)[number]['id']

/** Klien sudah mengirim pilihan: giliran fotografer. Sebelum itu, selama link masih bisa dipakai, giliran klien. */
export function inTab(g: GalleryListItem, tab: TabId) {
  if (tab === 'edit') return g.submittedAt !== null
  if (tab === 'waiting') return g.submittedAt === null && g.status === 'ready' && !g.accessClosed
  return true
}

/** Tab pembuka: yang pertama berisi, supaya halaman tidak dibuka dalam keadaan kosong. */
export function firstTab(list: GalleryListItem[]): TabId {
  return TABS.find((t) => list.some((g) => inTab(g, t.id)))?.id ?? 'all'
}

export function greeting(hour: number) {
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 19) return 'Selamat sore'
  return 'Selamat malam'
}
