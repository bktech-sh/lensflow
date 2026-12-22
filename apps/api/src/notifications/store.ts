export type NotificationKind = 'selection_submitted'
export type NotificationStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'

export interface NotificationRow {
  id: string
  studioId: string
  kind: NotificationKind
  dedupeKey: string
  payload: { galleryId: string }
  status: NotificationStatus
  attempts: number
  nextAttemptAt: Date
  sentAt: Date | null
  lastError: string | null
}

export interface NewNotification {
  studioId: string
  kind: NotificationKind
  dedupeKey: string
  payload: { galleryId: string }
  runAt: Date
}

/** Antrean notifikasi dan pengaturan penerimanya. Pengaturan memakai studioId dari pengguna yang login, tidak pernah dari masukan. */
export interface NotificationStore {
  /** Menambah pesan. False bila sudah ada pesan terbuka (pending/sending) dengan dedupeKey sama: kejadian digabung. */
  enqueue(n: NewNotification): Promise<boolean>
  /** Kapan pesan dengan dedupeKey ini terakhir terkirim, untuk jeda antar pesan. */
  lastSentAt(dedupeKey: string): Promise<Date | null>
  /**
   * Mengambil pesan yang jatuh tempo: status jadi sending, attempts naik satu, dan next_attempt_at diundur sejauh sewa.
   * Pekerja yang mati di tengah jalan membuat pesannya diambil lagi setelah sewa habis (dan percobaan itu tetap terhitung).
   */
  claimDue(now: Date, limit: number, leaseMs: number): Promise<NotificationRow[]>
  markSent(id: string, now: Date): Promise<void>
  markRetry(id: string, nextAttemptAt: Date, error: string): Promise<void>
  markFailed(id: string, error: string): Promise<void>
  markSkipped(id: string, reason: string): Promise<void>
  getNotifyEmail(studioId: string): Promise<string | null>
  setNotifyEmail(studioId: string, email: string | null): Promise<void>
}
