import { createHash } from 'node:crypto'
import type { GalleryStore } from '../galleries/store.js'
import { renderEmail } from './email-layout.js'
import { PermanentSendError, type EmailSender } from './email.js'
import type { NotificationRow, NotificationStore } from './store.js'

export interface NotifierDeps {
  store: NotificationStore
  /** Null bila server belum dikonfigurasi mengirim email: pesan ditandai skipped, bukan gagal diam-diam. */
  sender: EmailSender | null
  galleries: Pick<GalleryStore, 'getForStudio'>
  /** Alamat dashboard untuk tautan di email, tanpa garis miring di akhir. */
  appUrl: string
  now?: () => Date
  log?: (message: string, error?: unknown) => void
  /** Penundaan sebelum kirim, supaya pilihan yang diubah beruntun jadi satu pesan. */
  mergeDelayMs?: number
  /** Jarak minimum antar pesan untuk galeri yang sama. */
  cooldownMs?: number
  leaseMs?: number
  maxAttempts?: number
  /** Jeda sebelum percobaan ke-2, ke-3, dst. Percobaan terakhir yang gagal membuat pesan ditandai failed. */
  backoffMs?: number[]
  batchSize?: number
}

const CONTROL = /[\u0000-\u001f\u007f]+/g
/** Judul galeri berasal dari pengguna: buang karakter kontrol (baris baru palsu) dan batasi panjang. */
export const cleanLine = (s: string, max: number) => s.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

export function createNotifier(deps: NotifierDeps) {
  const { store, sender, galleries } = deps
  const now = deps.now ?? (() => new Date())
  const log = deps.log ?? ((m, e) => console.error(m, e))
  const appUrl = deps.appUrl.replace(/\/$/, '')
  const mergeDelayMs = deps.mergeDelayMs ?? 2 * 60_000
  const cooldownMs = deps.cooldownMs ?? 15 * 60_000
  const leaseMs = deps.leaseMs ?? 5 * 60_000
  const maxAttempts = deps.maxAttempts ?? 5
  const backoffMs = deps.backoffMs ?? [30_000, 2 * 60_000, 10 * 60_000, 60 * 60_000]
  const batchSize = deps.batchSize ?? 10

  /** Dipanggil saat klien menekan Kirim pilihan. Tidak pernah melempar: notifikasi tidak boleh menggagalkan klien. */
  async function selectionSubmitted(e: { studioId: string; galleryId: string }): Promise<void> {
    try {
      if ((await store.getNotifyEmail(e.studioId)) === null) return // pemilik studio belum mengaktifkan
      const dedupeKey = `selection:${e.galleryId}`
      const t = now().getTime()
      const last = await store.lastSentAt(dedupeKey)
      const runAt = new Date(Math.max(t + mergeDelayMs, last ? last.getTime() + cooldownMs : 0))
      await store.enqueue({ studioId: e.studioId, kind: 'selection_submitted', dedupeKey, payload: { galleryId: e.galleryId }, runAt })
    } catch (err) {
      log('notifikasi: gagal menambah ke antrean', err)
    }
  }

  async function deliver(row: NotificationRow): Promise<void> {
    const full = await galleries.getForStudio(row.studioId, row.payload.galleryId)
    if (!full) return store.markSkipped(row.id, 'galeri sudah dihapus')
    const to = await store.getNotifyEmail(row.studioId)
    if (to === null) return store.markSkipped(row.id, 'notifikasi dimatikan')
    if (!sender) return store.markSkipped(row.id, 'email belum dikonfigurasi di server')
    const count = full.selectedPositions.length
    if (!full.gallery.submittedAt || count === 0) return store.markSkipped(row.id, 'tidak ada pilihan terkirim')

    const title = cleanLine(full.gallery.title, 100)
    const limit = full.gallery.maxSelect !== null ? ` dari batas ${full.gallery.maxSelect}` : ''
    const { text, html } = renderEmail(appUrl, {
      heading: 'Pilihan klien sudah masuk',
      lines: [`Klien sudah mengirim pilihan foto untuk "${title}".`, `${count} foto dipilih${limit}.`],
      button: { label: 'Lihat pilihan', url: `${appUrl}/galleries/${full.gallery.id}` },
      note: 'Kamu menerima ini karena mengaktifkannya di Pengaturan. Matikan di sana kapan saja.',
    })

    const subject = `Klien memilih ${count} foto: ${title}`
    // Kunci stabil untuk isi yang sama: pengiriman ulang pesan yang sama tidak digandakan penyedia. Isi berubah = kunci baru.
    const idempotencyKey = `${row.id}:${createHash('sha256').update(`${to}\n${subject}\n${text}`).digest('hex').slice(0, 16)}`
    try {
      await sender.send({ to, subject, text, html, idempotencyKey })
    } catch (err) {
      const message = cleanLine(err instanceof Error ? err.message : 'gagal mengirim', 200)
      if (err instanceof PermanentSendError || row.attempts >= maxAttempts) return store.markFailed(row.id, message)
      const delay = backoffMs[Math.min(row.attempts - 1, backoffMs.length - 1)] ?? 60_000
      return store.markRetry(row.id, new Date(now().getTime() + delay), message)
    }
    // Di luar try: bila mencatat "terkirim" gagal, email SUDAH terkirim. Jangan dianggap gagal kirim (itu menggandakan email).
    // Galat naik ke tick; pesan tetap sending dan diambil lagi setelah sewa habis, dengan kunci idempotensi yang sama.
    await store.markSent(row.id, now())
  }

  /** Memproses pesan yang jatuh tempo. Satu pesan bermasalah tidak menghentikan yang lain. Mengembalikan jumlah yang diproses. */
  async function tick(): Promise<number> {
    const rows = await store.claimDue(now(), batchSize, leaseMs)
    for (const row of rows) {
      try {
        await deliver(row)
      } catch (err) {
        // Galat tak terduga (misalnya database): biarkan sewa habis, lalu pesan diambil lagi.
        log(`notifikasi ${row.id}: galat tak terduga`, err)
      }
    }
    return rows.length
  }

  /** Menjalankan tick berkala. Mengembalikan fungsi untuk berhenti. Satu tick berjalan pada satu waktu. */
  function start(intervalMs = 10_000): () => void {
    let running = false
    const timer = setInterval(() => {
      if (running) return
      running = true
      tick()
        .catch((err) => log('notifikasi: tick gagal', err))
        .finally(() => {
          running = false
        })
    }, intervalMs)
    timer.unref()
    return () => clearInterval(timer)
  }

  return { selectionSubmitted, tick, start }
}
export type Notifier = ReturnType<typeof createNotifier>
