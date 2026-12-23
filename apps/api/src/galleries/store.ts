import type { InvoiceInput, PaymentAccount, PlanId, ProcessingStatus, QuotaDenial } from '@memora/shared'

export interface GalleryRow {
  id: string
  studioId: string
  title: string
  clientId: string | null
  maxSelect: number | null
  status: ProcessingStatus
  error: string | null
  clientToken: string
  submittedAt: Date | null
  submittedPositions: number[] | null
  /** Kapan klien terakhir mengubah pilihan. */
  selectionUpdatedAt: Date | null
  accessClosedAt: Date | null
  /** ID folder Drive publik asal galeri. Null untuk galeri dari Picker. */
  sourceFolderId: string | null
  createdAt: Date
}

export interface PhotoRow {
  id: string
  galleryId: string
  position: number
  driveFileId: string
  originalName: string | null
  status: ProcessingStatus
  error: string | null
  width: number | null
  height: number | null
}

export interface GallerySummary extends GalleryRow {
  total: number
  ready: number
  failed: number
  /** Posisi foto siap pertama, atau null. */
  cover: number | null
  selectedPositions: number[]
}

export interface GalleryFull {
  gallery: GalleryRow
  photos: PhotoRow[]
  selectedPositions: number[]
  /** Hanya diisi untuk studio pemilik; rute klien tidak boleh menampilkannya. */
  client?: ClientRow | null
}

/** Galeri yang dibuka lewat link klien. Tidak dibatasi studio: token-nyalah yang menjadi kuncinya. */
export interface GalleryByToken extends GalleryFull {
  studioName: string
  /** Versi logo studio; null bila belum ada. */
  studioLogo: string | null
  studioColor: string | null
  /** Invoice galeri ini, untuk gerbang pembayaran. */
  invoice: InvoiceRow | null
}

export interface InvoiceRow extends InvoiceInput {
  galleryId: string
  seq: number
  year: number
  token: string
  createdAt: Date
}

export interface InvoiceByToken {
  invoice: InvoiceRow
  studioId: string
  title: string
  galleryToken: string
  galleryClosed: boolean
  clientName: string | null
  studioName: string
  studioLogo: string | null
  studioColor: string | null
  accounts: PaymentAccount[]
  qrisVersion: string | null
}

export interface NewGallery {
  title: string
  maxSelect: number | null
  clientToken: string
  sourceFolderId?: string
  clientId?: string | null
}

export interface ClientData {
  name: string
  location: string
  whatsapp: string
}
export interface ClientRow extends ClientData {
  id: string
}

export interface PhotoPatch {
  originalName?: string | null
  status?: ProcessingStatus
  error?: string | null
  width?: number | null
  height?: number | null
  objectKeyFull?: string | null
  objectKeyThumb?: string | null
}

/**
 * Akses data galeri. Semua metode yang menerima studioId HARUS membatasi hasil ke studio itu:
 * itulah satu-satunya penegak isolasi antar studio (RLS database menolak semua akses Data API).
 */
export interface GalleryStore {
  listForStudio(studioId: string): Promise<GallerySummary[]>
  getForStudio(studioId: string, id: string): Promise<GalleryFull | null>
  insertGallery(
    studioId: string,
    input: NewGallery,
    driveFileIds: string[]
  ): Promise<GalleryRow>
  /**
   * Seperti insertGallery, tapi menegakkan kuota paket studio. Pemeriksaan dan penyisipan terjadi dalam satu
   * transaksi yang mengunci baris studio, jadi dua pembuatan bersamaan tidak bisa sama-sama lolos di batas.
   * Hanya ini yang boleh dipakai rute; insertGallery (tanpa kuota) untuk tes dan seed.
   */
  createWithinQuota(
    studioId: string,
    input: NewGallery,
    driveFileIds: string[]
  ): Promise<{ ok: true; gallery: GalleryRow } | { ok: false; plan: PlanId; denial: QuotaDenial }>
  /** Paket dan pemakaian studio: jumlah galeri, dan jumlah foto di semua galerinya (semua status). */
  usageForStudio(studioId: string): Promise<{ plan: PlanId; galleries: number; photos: number }>
  getStudioLogo(studioId: string): Promise<string | null>
  setStudioLogo(studioId: string, version: string | null): Promise<void>
  getStudioColor(studioId: string): Promise<string | null>
  setStudioColor(studioId: string, color: string | null): Promise<void>
  getInvoice(studioId: string, galleryId: string): Promise<InvoiceRow | null>
  /** Membuat atau mengganti invoice galeri. Nomor dan token tetap sama saat diubah. Pemanggil wajib sudah memastikan galeri milik studio ini. */
  saveInvoice(studioId: string, galleryId: string, input: InvoiceInput, token: string, now: Date): Promise<InvoiceRow>
  deleteInvoice(studioId: string, galleryId: string): Promise<boolean>
  /** Dipakai halaman invoice. Token acak 192 bit; tidak ada filter studio. */
  getInvoiceByToken(token: string): Promise<InvoiceByToken | null>
  getPayment(studioId: string): Promise<{ accounts: PaymentAccount[]; qris: string | null }>
  setPaymentAccounts(studioId: string, accounts: PaymentAccount[]): Promise<void>
  setQris(studioId: string, version: string | null): Promise<void>
  /** Dipakai halaman klien. Token acak 192 bit; tidak ada filter studio. */
  getByClientToken(token: string): Promise<GalleryByToken | null>
  /** Mengganti seluruh pilihan klien. Hanya foto "ready" milik galeri ini yang dihitung. Mengembalikan posisi yang tersimpan. */
  replaceSelection(galleryId: string, positions: number[], now: Date): Promise<number[]>
  /** Menandai pilihan saat ini sebagai kiriman klien. Mengembalikan posisi yang dikirim. */
  submitSelection(galleryId: string, now: Date): Promise<number[]>
  photosWithStatus(galleryId: string, status: ProcessingStatus): Promise<PhotoRow[]>
  updatePhoto(photoId: string, patch: PhotoPatch): Promise<void>
  /** Mengembalikan foto gagal ke "processing" untuk dicoba lagi. Mengembalikan jumlahnya. */
  requeueFailedPhotos(galleryId: string): Promise<number>
  updateGallery(galleryId: string, patch: { status?: ProcessingStatus; error?: string | null; accessClosedAt?: Date | null; maxSelect?: number | null }): Promise<void>
  /** Menghapus galeri beserta foto dan pilihannya (cascade). Hanya bila milik studio ini. Mengembalikan false bila tidak ada. */
  deleteGallery(studioId: string, galleryId: string): Promise<boolean>
  listClients(studioId: string): Promise<Array<ClientRow & { galleries: number }>>
  getClient(studioId: string, id: string): Promise<ClientRow | null>
  insertClient(studioId: string, data: ClientData): Promise<ClientRow>
  /** False bila klien tidak ada di studio ini. */
  updateClient(studioId: string, id: string, data: ClientData): Promise<boolean>
  /** Galerinya tetap ada, hanya tautannya yang lepas. */
  deleteClient(studioId: string, id: string): Promise<boolean>
  /** Pemanggil wajib sudah memastikan galeri dan klien milik studio yang sama. */
  setGalleryClient(galleryId: string, clientId: string | null): Promise<void>
  /** Saat server start: apa pun yang masih "processing" tidak punya pekerja lagi, jadi ditandai gagal. */
  failInterrupted(): Promise<{ galleries: number; photos: number }>
}
