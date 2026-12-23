import { imageKey, type Storage } from '../storage/index.js'
import { PhotoError, type DriveAuth, type DriveClient } from './drive.js'
import type { GalleryStore } from './store.js'

function semaphore(max: number) {
  let active = 0
  const waiters: Array<() => void> = []
  return async function run<T>(job: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiters.push(resolve))
    active++
    try {
      return await job()
    } finally {
      active--
      waiters.shift()?.()
    }
  }
}

export interface ProcessorDeps {
  store: GalleryStore
  storage: Storage
  drive: DriveClient
  /** Jumlah foto yang diproses bersamaan, untuk seluruh server (bukan per galeri). */
  concurrency?: number
  log?: (msg: string, err?: unknown) => void
}

/**
 * Memproses galeri di dalam proses API: ambil thumbnail dari Drive, simpan ke storage, catat status per foto.
 * Token Google (atau API key) hanya ada di argumen fungsi ini; tidak disimpan di mana pun dan tidak masuk log.
 * Status per foto ada di database, jadi proses yang terputus bisa dicoba ulang. Belum memakai antrean (BullMQ).
 */
export function createGalleryProcessor({ store, storage, drive, concurrency = 3, log = console.error }: ProcessorDeps) {
  const slots = semaphore(concurrency)
  const active = new Set<string>()
  const pending = new Set<Promise<void>>()

  async function run(galleryId: string, auth: DriveAuth) {
    try {
      const queue = await store.photosWithStatus(galleryId, 'processing')
      await Promise.all(
        queue.map((p) =>
          slots(async () => {
            try {
              const src = await drive.fetchPhoto(auth, p.driveFileId)
              await storage.put(imageKey(galleryId, p.position, 'full'), src.full, src.fullType)
              await storage.put(imageKey(galleryId, p.position, 'thumb'), src.thumb, src.thumbType)
              await store.updatePhoto(p.id, {
                status: 'ready',
                error: null,
                originalName: src.name || null,
                width: src.width,
                height: src.height,
                objectKeyFull: imageKey(galleryId, p.position, 'full'),
                objectKeyThumb: imageKey(galleryId, p.position, 'thumb'),
              })
            } catch (e) {
              if (!(e instanceof PhotoError)) log(`[galeri ${galleryId}] foto ${p.position} gagal`, e)
              const message = e instanceof PhotoError ? e.message.slice(0, 200) : 'gagal menyimpan foto'
              await store.updatePhoto(p.id, { status: 'failed', error: message })
            }
          })
        )
      )
      const ready = (await store.photosWithStatus(galleryId, 'ready')).length
      await store.updateGallery(galleryId, ready > 0 ? { status: 'ready', error: null } : { status: 'failed', error: 'semua foto gagal diproses' })
    } catch (e) {
      log(`[galeri ${galleryId}] pemrosesan berhenti`, e)
      await store.updateGallery(galleryId, { status: 'failed', error: 'pemrosesan berhenti tak terduga' }).catch(() => undefined)
    } finally {
      active.delete(galleryId)
    }
  }

  return {
    /** Mulai di latar belakang. Aman dipanggil dua kali untuk galeri yang sama: panggilan kedua diabaikan. */
    start(galleryId: string, auth: DriveAuth): void {
      if (active.has(galleryId)) return
      active.add(galleryId)
      const p = run(galleryId, auth).finally(() => pending.delete(p))
      pending.add(p)
    },
    isRunning: (galleryId: string) => active.has(galleryId),
    /** Menunggu semua pekerjaan selesai. Untuk tes dan shutdown. */
    idle: async () => {
      while (pending.size) await Promise.all([...pending])
    },
  }
}
export type GalleryProcessor = ReturnType<typeof createGalleryProcessor>
