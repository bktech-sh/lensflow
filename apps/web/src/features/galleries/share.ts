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

/** Status pilihan klien untuk lencana di detail galeri. */
export function selectionStatus(g: Pick<GalleryDetail, 'submittedAt' | 'changedSinceSubmit'>, selectedCount: number) {
  if (!g.submittedAt) {
    return selectedCount > 0
      ? { label: 'Belum dikirim', className: 'bg-warning/15 text-warning' }
      : { label: 'Belum memilih', className: 'bg-muted text-muted-foreground' }
  }
  return g.changedSinceSubmit
    ? { label: 'Diubah setelah kirim', className: 'bg-warning/15 text-warning' }
    : { label: 'Terkirim', className: 'bg-success/15 text-success' }
}
