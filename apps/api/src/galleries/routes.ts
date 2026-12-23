import { randomBytes } from 'node:crypto'
import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { createFolderGalleryRequest, createGalleryRequest, folderPreviewRequest, MAX_PHOTOS, parseFolderLink, PLANS, quotaMessage, retryGalleryRequest, setAccessInput, setMaxSelectInput, setGalleryClientInput, type FolderPreview, type GalleryCreated, type StudioUsage } from '@memora/shared'
import type { RateLimiter } from '../auth/rate-limit.js'
import type { AuthEnv } from '../auth/routes.js'
import { galleryPrefix, imageKey, sniffImageType, type Storage } from '../storage/index.js'
import type { DriveAuth } from './drive.js'
import { FolderError, readFolder, type FolderSource } from './folder.js'
import type { GalleryProcessor } from './processor.js'
import type { GalleryStore } from './store.js'
import { toDetail, toListItem } from './views.js'

export interface GalleryDeps {
  store: GalleryStore
  processor: GalleryProcessor
  storage: Storage
  authenticate: MiddlewareHandler<AuthEnv>
  log?: (message: string, error: unknown) => void
  limiter: RateLimiter
  /** Null bila DRIVE_API_KEY kosong: link folder publik dimatikan. */
  folderSource: FolderSource | null
}

/** Satu studio tidak boleh membebani server dengan terlalu banyak galeri yang diproses bersamaan. */
const MAX_PROCESSING_PER_STUDIO = 3

/** Membaca folder memakai jatah API key bersama, jadi dibatasi per studio. */
const FOLDER_READS = 30
const FOLDER_WINDOW_MS = 10 * 60_000

const FOLDER_OFF = 'Link folder belum diaktifkan di server.'
const BAD_LINK = 'Itu bukan link folder Google Drive.'
const BUSY = 'masih ada galeri yang diproses; tunggu sampai selesai'

const idParam = z.uuid()

export function createGalleryRoutes({ store, processor, storage, authenticate, limiter, folderSource, log = (m, e) => console.error(m, e) }: GalleryDeps) {
  const app = new Hono<AuthEnv>()
  app.use('*', authenticate)
  app.use('*', bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json({ error: 'permintaan terlalu besar' }, 413) }))
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  app.get('/', async (c) => {
    const rows = await store.listForStudio(c.get('auth').studioId)
    return c.json(rows.map(toListItem))
  })

  // Paket dan pemakaian studio, untuk ditampilkan di dashboard. Harus didaftarkan sebelum '/:id'.
  app.get('/usage', async (c) => {
    const u = await store.usageForStudio(c.get('auth').studioId)
    const plan = PLANS[u.plan]
    return c.json({
      plan: u.plan,
      planName: plan.name,
      limits: { maxGalleries: plan.maxGalleries, maxPhotos: plan.maxPhotos },
      used: { galleries: u.galleries, photos: u.photos },
      folderLinkEnabled: folderSource !== null,
    } satisfies StudioUsage)
  })

  /** Membaca folder dari link. Melempar FolderError dengan pesan aman. */
  async function openFolder(studioId: string, link: string) {
    if (!folderSource) return { error: FOLDER_OFF, status: 503 as const }
    const ref = parseFolderLink(link)
    if (!ref) return { error: BAD_LINK, status: 400 as const }
    if (!limiter.take(`folder:${studioId}`, FOLDER_READS, FOLDER_WINDOW_MS)) return { error: 'terlalu sering membaca folder; coba lagi beberapa menit', status: 429 as const }
    try {
      return { folder: await readFolder(folderSource, ref), folderId: ref.id, apiKey: folderSource.apiKey }
    } catch (e) {
      if (!(e instanceof FolderError)) throw e
      return { error: e.message, status: e.status }
    }
  }

  async function isBusy(studioId: string) {
    return (await store.listForStudio(studioId)).filter((g) => g.status === 'processing').length >= MAX_PROCESSING_PER_STUDIO
  }

  app.post('/folder-preview', async (c) => {
    const parsed = folderPreviewRequest.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
    const opened = await openFolder(c.get('auth').studioId, parsed.data.folderLink)
    if ('error' in opened) return c.json({ error: opened.error }, opened.status)
    const { name, expansion: e } = opened.folder
    return c.json({ name, photos: e.ids.length, folders: e.folders, files: e.files, tooDeep: e.tooDeep, skipped: e.skipped, overLimit: e.overLimit } satisfies FolderPreview)
  })

  app.post('/', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    const { studioId } = c.get('auth')

    // Klien opsional. Harus milik studio ini; diperiksa sebelum membaca Drive.
    const chosen = setGalleryClientInput.partial().safeParse(body)
    if (!chosen.success) return c.json({ error: 'permintaan tidak valid' }, 400)
    const clientId = chosen.data.clientId ?? null
    if (clientId && !(await store.getClient(studioId, clientId))) return c.json({ error: 'klien tidak ditemukan' }, 404)

    let input: { title: string; maxSelect: number | null; sourceFolderId?: string }
    let driveFileIds: string[]
    let driveAuth: DriveAuth
    if (typeof body === 'object' && body !== null && 'folderLink' in body) {
      const parsed = createFolderGalleryRequest.safeParse(body)
      if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
      if (await isBusy(studioId)) return c.json({ error: BUSY }, 429)
      // Daftar foto selalu dibaca ulang di server; ID dari browser tidak dipakai.
      const opened = await openFolder(studioId, parsed.data.folderLink)
      if ('error' in opened) return c.json({ error: opened.error }, opened.status)
      const { ids, overLimit } = opened.folder.expansion
      if (overLimit) return c.json({ error: `Lebih dari ${MAX_PHOTOS} foto. Pilih folder yang lebih kecil.` }, 422)
      if (ids.length === 0) return c.json({ error: 'Tidak ada foto JPG, PNG, WebP, atau HEIC di folder itu.' }, 422)
      input = { title: parsed.data.title, maxSelect: parsed.data.maxSelect, sourceFolderId: opened.folderId }
      driveFileIds = ids
      driveAuth = { apiKey: opened.apiKey }
    } else {
      const parsed = createGalleryRequest.safeParse(body)
      if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
      if (await isBusy(studioId)) return c.json({ error: BUSY }, 429)
      input = { title: parsed.data.title, maxSelect: parsed.data.maxSelect }
      driveFileIds = [...new Set(parsed.data.driveFileIds)]
      driveAuth = parsed.data.driveAccessToken
    }

    const clientToken = randomBytes(24).toString('base64url')
    const made = await store.createWithinQuota(studioId, { ...input, clientId, clientToken }, driveFileIds)
    if (!made.ok) {
      // 403, bukan 401: 401 berarti sesi habis dan membuat dashboard mengeluarkan pengguna.
      return c.json({ error: quotaMessage(made.plan, made.denial, driveFileIds.length), code: `quota_${made.denial.reason}`, limit: made.denial.limit, used: made.denial.used }, 403)
    }
    const gallery = made.gallery
    processor.start(gallery.id, driveAuth)
    return c.json({ id: gallery.id, clientToken: gallery.clientToken } satisfies GalleryCreated, 201)
  })

  app.get('/:id', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    // Galeri studio lain dan galeri yang tidak ada menjawab sama (404), supaya ID tidak bisa diselidiki.
    const full = id.success ? await store.getForStudio(c.get('auth').studioId, id.data) : null
    if (!full) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    return c.json(toDetail(full))
  })

  // Pratinjau untuk fotografer. Terpisah dari rute klien: tetap bisa dilihat saat akses klien ditutup,
  // dan terkunci ke studio pemilik lewat login, bukan lewat token link.
  app.get('/:id/img/:n/:size', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const full = id.success ? await store.getForStudio(c.get('auth').studioId, id.data) : null
    const n = /^\d{1,6}$/.test(c.req.param('n')) ? Number(c.req.param('n')) : -1
    const size = z.enum(['thumb', 'full']).safeParse(c.req.param('size'))
    const photo = full?.photos.find((p) => p.position === n && p.status === 'ready')
    if (!full || !photo || !size.success) return c.json({ error: 'foto tidak ditemukan' }, 404)

    // Kunci dibentuk dari ID galeri dan posisi, bukan dari input.
    const bytes = await storage.get(imageKey(full.gallery.id, photo.position, size.data))
    const type = bytes ? sniffImageType(bytes) : null
    if (!bytes || !type) return c.json({ error: 'foto tidak ditemukan' }, 404)
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type })
  })

  // Menutup atau membuka akses klien. Idempotent: mengulang permintaan yang sama tidak mengubah apa pun.
  app.patch('/:id/access', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const full = id.success ? await store.getForStudio(c.get('auth').studioId, id.data) : null
    if (!full) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    const parsed = setAccessInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)

    const wasClosed = full.gallery.accessClosedAt !== null
    if (parsed.data.closed !== wasClosed) {
      await store.updateGallery(full.gallery.id, { accessClosedAt: parsed.data.closed ? new Date() : null })
    }
    return c.json({ accessClosed: parsed.data.closed })
  })

  // Batas pilihan tidak boleh di bawah yang sudah dipilih: klien jadi tidak bisa menyimpan perubahan apa pun.
  app.patch('/:id/max', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const full = id.success ? await store.getForStudio(c.get('auth').studioId, id.data) : null
    if (!full) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    const parsed = setMaxSelectInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'batas harus bilangan bulat mulai dari 1' }, 400)
    const { maxSelect } = parsed.data
    const picked = full.selectedPositions.length
    if (maxSelect !== null && maxSelect < picked) return c.json({ error: `klien sudah memilih ${picked} foto` }, 409)
    await store.updateGallery(full.gallery.id, { maxSelect })
    return c.body(null, 204)
  })

  app.patch('/:id/client', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const { studioId } = c.get('auth')
    const full = id.success ? await store.getForStudio(studioId, id.data) : null
    if (!full) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    const parsed = setGalleryClientInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
    const { clientId } = parsed.data
    if (clientId && !(await store.getClient(studioId, clientId))) return c.json({ error: 'klien tidak ditemukan' }, 404)
    await store.setGalleryClient(full.gallery.id, clientId)
    return c.body(null, 204)
  })

  // Hapus permanen: gambar di storage, lalu baris DB (foto dan pilihan ikut lewat cascade).
  // Storage dulu: bila gagal, baris DB tetap ada sehingga hapus bisa diulang dan tidak ada gambar yatim.
  app.delete('/:id', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const { studioId } = c.get('auth')
    const full = id.success ? await store.getForStudio(studioId, id.data) : null
    if (!full) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    if (full.gallery.status === 'processing' || processor.isRunning(full.gallery.id)) {
      return c.json({ error: 'galeri masih diproses; tunggu sampai selesai' }, 409)
    }
    try {
      await storage.deletePrefix(galleryPrefix(full.gallery.id))
    } catch (e) {
      log('hapus galeri: gagal menghapus gambar dari storage', e)
      return c.json({ error: 'gagal menghapus gambar dari penyimpanan; coba lagi' }, 502)
    }
    if (!(await store.deleteGallery(studioId, full.gallery.id))) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    return c.body(null, 204)
  })

  app.post('/:id/retry', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const full = id.success ? await store.getForStudio(c.get('auth').studioId, id.data) : null
    if (!full) return c.json({ error: 'galeri tidak ditemukan' }, 404)
    const parsed = retryGalleryRequest.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)

    const driveAuth: DriveAuth | null =
      full.gallery.sourceFolderId && folderSource ? { apiKey: folderSource.apiKey } : (parsed.data.driveAccessToken ?? null)
    if (!driveAuth) return c.json({ error: full.gallery.sourceFolderId ? FOLDER_OFF : 'butuh izin Google untuk mencoba ulang' }, full.gallery.sourceFolderId ? 503 : 400)

    if (processor.isRunning(full.gallery.id) || full.gallery.status === 'processing') {
      return c.json({ error: 'galeri masih diproses' }, 409)
    }
    if ((await store.requeueFailedPhotos(full.gallery.id)) === 0) return c.json({ error: 'tidak ada foto yang gagal' }, 409)
    await store.updateGallery(full.gallery.id, { status: 'processing', error: null })
    processor.start(full.gallery.id, driveAuth)
    return c.body(null, 202)
  })

  return app
}
