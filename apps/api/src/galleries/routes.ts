import { randomBytes } from 'node:crypto'
import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { createGalleryRequest, PLANS, quotaMessage, retryGalleryRequest, setAccessInput, type GalleryCreated, type StudioUsage } from '@memora/shared'
import type { AuthEnv } from '../auth/routes.js'
import { galleryPrefix, imageKey, sniffImageType, type Storage } from '../storage/index.js'
import type { GalleryProcessor } from './processor.js'
import type { GalleryStore } from './store.js'
import { toDetail, toListItem } from './views.js'

export interface GalleryDeps {
  store: GalleryStore
  processor: GalleryProcessor
  storage: Storage
  authenticate: MiddlewareHandler<AuthEnv>
  log?: (message: string, error: unknown) => void
}

/** Satu studio tidak boleh membebani server dengan terlalu banyak galeri yang diproses bersamaan. */
const MAX_PROCESSING_PER_STUDIO = 3

const idParam = z.uuid()

export function createGalleryRoutes({ store, processor, storage, authenticate, log = (m, e) => console.error(m, e) }: GalleryDeps) {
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
    } satisfies StudioUsage)
  })

  app.post('/', async (c) => {
    const parsed = createGalleryRequest.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
    const { driveAccessToken, driveFileIds, title, maxSelect } = parsed.data
    const { studioId } = c.get('auth')

    const busy = (await store.listForStudio(studioId)).filter((g) => g.status === 'processing').length
    if (busy >= MAX_PROCESSING_PER_STUDIO) return c.json({ error: 'masih ada galeri yang diproses; tunggu sampai selesai' }, 429)

    const uniqueIds = [...new Set(driveFileIds)]
    const clientToken = randomBytes(24).toString('base64url')
    const made = await store.createWithinQuota(studioId, { title, maxSelect, clientToken }, uniqueIds)
    if (!made.ok) {
      // 403, bukan 401: 401 berarti sesi habis dan membuat dashboard mengeluarkan pengguna.
      return c.json({ error: quotaMessage(made.plan, made.denial, uniqueIds.length), code: `quota_${made.denial.reason}`, limit: made.denial.limit, used: made.denial.used }, 403)
    }
    const gallery = made.gallery
    processor.start(gallery.id, driveAccessToken)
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

    if (processor.isRunning(full.gallery.id) || full.gallery.status === 'processing') {
      return c.json({ error: 'galeri masih diproses' }, 409)
    }
    if ((await store.requeueFailedPhotos(full.gallery.id)) === 0) return c.json({ error: 'tidak ada foto yang gagal' }, 409)
    await store.updateGallery(full.gallery.id, { status: 'processing', error: null })
    processor.start(full.gallery.id, parsed.data.driveAccessToken)
    return c.body(null, 202)
  })

  return app
}
