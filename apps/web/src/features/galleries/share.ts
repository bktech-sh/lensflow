import type { GalleryDetail } from '@memora/shared'

/** Link yang dikirim ke klien. */
export function clientUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/s/${token}`
}

/** Link WhatsApp dengan pesan siap kirim. Tanpa nomor: fotografer memilih penerimanya sendiri. */
export function whatsappUrl(title: string, link: string, phone = ''): string {
  const text = `Halo, foto "${title}" sudah siap dipilih. Buka link ini, tandai hati pada foto yang ingin diedit, lalu tekan Kirim pilihan:\n${link}`
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}

/** Nama file foto yang dipilih klien, satu per baris, urut sesuai posisi. Untuk dicari di Lightroom. */
export function selectedFileNames(photos: GalleryDetail['photos']): string {
  return photos
    .filter((p) => p.selected && p.name)
    .sort((a, b) => a.position - b.position)
    .map((p) => p.name)
    .join('\n')
}

export function selectionSummary(g: Pick<GalleryDetail, 'submittedAt' | 'changedSinceSubmit'>, selectedCount: number): string {
  if (!g.submittedAt) return selectedCount > 0 ? `Klien sudah memilih ${selectedCount} foto, tapi belum menekan Kirim.` : 'Klien belum memilih foto.'
  return g.changedSinceSubmit
    ? `Klien mengubah pilihan setelah mengirim. Sekarang ${selectedCount} foto terpilih.`
    : `Klien sudah mengirim ${selectedCount} foto.`
}
