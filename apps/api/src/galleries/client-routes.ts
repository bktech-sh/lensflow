import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { clientToken, setSelectionInput, type ClientGalleryView, type SelectionResult, invoiceTotal, paymentLocked } from '@memora/shared'
import type { RateLimiter } from '../auth/rate-limit.js'
import { imageKey, logoKey, sniffImageType, type Storage } from '../storage/index.js'
import type { GalleryByToken, GalleryStore } from './store.js'
import { sharePreviewHtml } from './share-preview.js'
import { changedSinceSubmit } from './views.js'

export interface ClientDeps {
  store: GalleryStore
  storage: Storage
  limiter: RateLimiter
  clientIp: (c: Context) => string
  now?: () => Date
  /** Alamat web, untuk tautan dan gambar di pratinjau link. */
  webOrigin: string
  /** Dipanggil setelah pilihan klien pertama kali dikirim atau berubah. Galatnya tidak boleh memengaruhi klien. */
  onSelectionSubmitted?: (e: { studioId: string; galleryId: string }) => Promise<void> | void
}

const WINDOW_MS = 15 * 60 * 1000

export function toClientView(g: GalleryByToken): ClientGalleryView {
  const { gallery, photos, studioName, selectedPositions } = g
  const selected = [...selectedPositions].sort((a, b) => a - b)
  return {
    title: gallery.title,
    studio: studioName,
    logo: g.studioLogo,
    color: g.studioColor,
    status: gallery.status,
    progress: {
      total: photos.length,
      ready: photos.filter((p) => p.status === 'ready').length,
      failed: photos.filter((p) => p.status === 'failed').length,
    },
    maxSelect: gallery.maxSelect,
    // Hanya foto siap. Nama file asli dan ID Drive tidak pernah dikirim ke klien.
    photos: photos.filter((p) => p.status === 'ready').map((p) => ({ n: p.position, w: p.width, h: p.height })),
    selected,
    submittedAt: gallery.submittedAt?.toISOString() ?? null,
    changedSinceSubmit: changedSinceSubmit(gallery.submittedAt, gallery.submittedPositions, selected),
  }
}

/**
 * Rute publik untuk klien. Satu-satunya kunci adalah token di URL (192 bit acak), jadi:
 * tidak ada cookie (tidak ada CSRF), tebakan token dibatasi per IP, dan semua jawaban tidak boleh di-cache bersama
 * atau diindeks mesin pencari.
 */
export function createClientRoutes({ store, storage, limiter, clientIp, webOrigin, now = () => new Date(), onSelectionSubmitted }: ClientDeps) {
  const app = new Hono()

  app.use('*', async (c, next) => {
    await next()
    c.header('X-Robots-Tag', 'noindex, nofollow')
    c.header('Referrer-Policy', 'no-referrer')
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
  })

  const notFound = (c: Context) => c.json({ error: 'galeri tidak ditemukan' }, 404)

  /** Memuat galeri dari token. Token ngawur atau tidak dikenal dihitung sebagai tebakan per IP. */
  async function load(c: Context): Promise<GalleryByToken | Response> {
    if (!limiter.take(`s:ip:${clientIp(c)}`, 6000, WINDOW_MS)) return c.json({ error: 'terlalu banyak permintaan' }, 429)
    const raw = c.req.param('token') ?? ''
    const parsed = clientToken.safeParse(raw)
    const g = parsed.success ? await store.getByClientToken(parsed.data) : null
    if (!g) {
      if (!limiter.take(`s:miss:${clientIp(c)}`, 30, WINDOW_MS)) return c.json({ error: 'terlalu banyak permintaan' }, 429)
      return notFound(c)
    }
    // Akses ditutup fotografer: semua rute menolak sama, termasuk gambar, pilihan, dan kirim.
    // 403 (bukan 404) supaya halaman klien bisa menjelaskan bahwa link-nya benar tapi sedang ditutup.
    if (g.gallery.accessClosedAt) return c.json({ error: 'akses galeri ditutup', closed: true }, 403)
    // Tertahan pembayaran: sama ketatnya, hanya pesannya menunjuk ke invoice (token invoice boleh diketahui pemegang link galeri).
    const inv = g.invoice
    if (inv && paymentLocked(inv.lockUntil, invoiceTotal(inv.items), inv.paid)) {
      return c.json({ error: 'menunggu pembayaran', payment: inv.token }, 402)
    }
    return g
  }

  app.get('/:token', async (c) => {
    const g = await load(c)
    return g instanceof Response ? g : c.json(toClientView(g))
  })

  app.get('/:token/img/:n/:size', async (c) => {
    const g = await load(c)
    if (g instanceof Response) return g
    const n = /^\d{1,6}$/.test(c.req.param('n')) ? Number(c.req.param('n')) : -1
    const size = z.enum(['thumb', 'full']).safeParse(c.req.param('size'))
    const photo = g.photos.find((p) => p.position === n && p.status === 'ready')
    if (!photo || !size.success) return c.json({ error: 'foto tidak ditemukan' }, 404)

    // Kunci dibentuk dari ID galeri dan posisi, bukan dari input klien.
    const bytes = await storage.get(imageKey(g.gallery.id, photo.position, size.data))
    const type = bytes ? sniffImageType(bytes) : null
    if (!bytes || !type) return c.json({ error: 'foto tidak ditemukan' }, 404)
    // Foto tidak berubah setelah siap, jadi boleh di-cache di browser klien (bukan di cache bersama).
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' })
  })

  app.get('/:token/og', async (c) => {
    const g = await load(c)
    const gallery = g instanceof Response ? null : { title: g.gallery.title, studio: g.studioName }
    return c.html(sharePreviewHtml(webOrigin, c.req.param('token'), gallery))
  })

  app.get('/:token/logo', async (c) => {
    const g = await load(c)
    if (g instanceof Response) return g
    const bytes = g.studioLogo ? await storage.get(logoKey(g.gallery.studioId)) : null
    const type = bytes ? sniffImageType(bytes) : null
    if (!bytes || !type) return c.json({ error: 'logo tidak ditemukan' }, 404)
    // URL di halaman klien memuat versi logo, jadi aman di-cache di browser.
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' })
  })

  const bodyCap = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: 'permintaan terlalu besar' }, 413) })

  const result = (selected: number[], submittedAt: Date | null, submitted: number[] | null): SelectionResult => ({
    selected,
    submittedAt: submittedAt?.toISOString() ?? null,
    changedSinceSubmit: changedSinceSubmit(submittedAt, submitted, selected),
  })

  app.put('/:token/selection', bodyCap, async (c) => {
    const g = await load(c)
    if (g instanceof Response) return g
    if (!limiter.take(`s:mut:${g.gallery.id}`, 120, 60_000)) return c.json({ error: 'terlalu banyak permintaan' }, 429)
    if (g.gallery.status !== 'ready') return c.json({ error: 'galeri belum siap' }, 409)

    const parsed = setSelectionInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
    const wanted = [...new Set(parsed.data.selected)]
    const ready = new Set(g.photos.filter((p) => p.status === 'ready').map((p) => p.position))
    if (wanted.some((n) => !ready.has(n))) return c.json({ error: 'foto tidak valid' }, 400)
    if (g.gallery.maxSelect !== null && wanted.length > g.gallery.maxSelect) {
      return c.json({ error: 'melebihi batas pilihan', max: g.gallery.maxSelect }, 422)
    }

    const saved = await store.replaceSelection(g.gallery.id, wanted, now())
    return c.json(result(saved, g.gallery.submittedAt, g.gallery.submittedPositions))
  })

  app.post('/:token/submit', bodyCap, async (c) => {
    const g = await load(c)
    if (g instanceof Response) return g
    if (!limiter.take(`s:mut:${g.gallery.id}`, 120, 60_000)) return c.json({ error: 'terlalu banyak permintaan' }, 429)
    if (g.gallery.status !== 'ready') return c.json({ error: 'galeri belum siap' }, 409)
    if (g.selectedPositions.length === 0) return c.json({ error: 'pilih minimal satu foto' }, 400)

    const at = now()
    const previous = g.gallery.submittedPositions
    const sent = await store.submitSelection(g.gallery.id, at)
    // Beri tahu fotografer hanya bila ini kiriman pertama atau isinya berubah. Kirim ulang yang sama persis tidak perlu notifikasi.
    const same = previous !== null && previous.length === sent.length && sent.every((n) => previous.includes(n))
    if (!same && onSelectionSubmitted) {
      try {
        await onSelectionSubmitted({ studioId: g.gallery.studioId, galleryId: g.gallery.id })
      } catch {
        /* notifikasi tidak boleh menggagalkan klien */
      }
    }
    return c.json(result(sent, at, sent))
  })

  return app
}
