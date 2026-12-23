import { type GalleryListItem } from '@memora/shared'

/** Angka ringkas dashboard, dihitung dari daftar galeri yang sudah dimuat. */
export function summarize(list: GalleryListItem[]) {
  return {
    galleries: list.length,
    photos: list.reduce((n, g) => n + g.ready, 0),
    received: list.filter((g) => g.submittedAt).length,
    waiting: list.filter((g) => !g.submittedAt && g.status === 'ready' && !g.accessClosed).length,
  }
}

/** Galeri untuk banner: pilihan klien yang paling baru masuk, kalau belum ada maka galeri terbaru yang punya foto. */
export function featured(list: GalleryListItem[]): GalleryListItem | undefined {
  const submitted = list.filter((g) => g.submittedAt).sort((a, b) => b.submittedAt!.localeCompare(a.submittedAt!))
  return submitted[0] ?? list.find((g) => g.cover !== null) ?? list[0]
}

export function greeting(hour: number) {
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 19) return 'Selamat sore'
  return 'Selamat malam'
}
