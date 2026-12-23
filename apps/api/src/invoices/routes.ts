import { randomBytes } from 'node:crypto'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { clientToken, invoiceInput, paymentLocked, type OwnerInvoice, type PublicInvoice } from '@memora/shared'
import type { AuthEnv } from '../auth/routes.js'
import type { RateLimiter } from '../auth/rate-limit.js'
import type { GalleryStore, InvoiceByToken, InvoiceRow } from '../galleries/store.js'
import { logoKey, qrisKey, sniffImageType, type Storage } from '../storage/index.js'
import { invoicePreviewHtml } from '../galleries/share-preview.js'
import { invoiceView } from './views.js'

const owner = (v: InvoiceRow): OwnerInvoice => {
  const view = invoiceView(v)
  return { ...view, token: v.token, lockUntil: v.lockUntil, locked: paymentLocked(v.lockUntil, view.total, v.paid) }
}

/** Invoice satu galeri, untuk studio pemiliknya. studioId selalu dari sesi login. */
export function createInvoiceRoutes({ store, authenticate, now = () => new Date() }: { store: GalleryStore; authenticate: MiddlewareHandler<AuthEnv>; now?: () => Date }) {
  const app = new Hono<AuthEnv>()
  app.use('*', authenticate)
  app.use('*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'permintaan terlalu besar' }, 413) }))
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  const notFound = { error: 'galeri tidak ditemukan' }
  async function gallery(c: Context<AuthEnv>) {
    const id = z.uuid().safeParse(c.req.param('galleryId'))
    return id.success ? await store.getForStudio(c.get('auth').studioId, id.data) : null
  }

  app.get('/:galleryId', async (c) => {
    const g = await gallery(c)
    if (!g) return c.json(notFound, 404)
    const v = await store.getInvoice(c.get('auth').studioId, g.gallery.id)
    return c.json({ invoice: v ? owner(v) : null })
  })

  app.put('/:galleryId', async (c) => {
    const g = await gallery(c)
    if (!g) return c.json(notFound, 404)
    const parsed = invoiceInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'data invoice tidak valid' }, 400)
    const v = await store.saveInvoice(c.get('auth').studioId, g.gallery.id, parsed.data, randomBytes(24).toString('base64url'), now())
    return c.json({ invoice: owner(v) })
  })

  app.delete('/:galleryId', async (c) => {
    const g = await gallery(c)
    if (!g || !(await store.deleteInvoice(c.get('auth').studioId, g.gallery.id))) return c.json({ error: 'invoice tidak ditemukan' }, 404)
    return c.body(null, 204)
  })

  return app
}

export interface PublicInvoiceDeps {
  store: GalleryStore
  storage: Storage
  limiter: RateLimiter
  clientIp: (c: Context) => string
  webOrigin: string
}

const WINDOW_MS = 15 * 60 * 1000

/** Halaman invoice publik. Satu-satunya kunci adalah token di URL, dengan aturan yang sama seperti link galeri. */
export function createPublicInvoiceRoutes({ store, storage, limiter, clientIp, webOrigin }: PublicInvoiceDeps) {
  const app = new Hono()

  app.use('*', async (c, next) => {
    await next()
    c.header('X-Robots-Tag', 'noindex, nofollow')
    c.header('Referrer-Policy', 'no-referrer')
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
  })

  async function load(c: Context): Promise<InvoiceByToken | Response> {
    if (!limiter.take(`i:ip:${clientIp(c)}`, 600, WINDOW_MS)) return c.json({ error: 'terlalu banyak permintaan' }, 429)
    const parsed = clientToken.safeParse(c.req.param('token') ?? '')
    const found = parsed.success ? await store.getInvoiceByToken(parsed.data) : null
    if (found) return found
    if (!limiter.take(`i:miss:${clientIp(c)}`, 30, WINDOW_MS)) return c.json({ error: 'terlalu banyak permintaan' }, 429)
    return c.json({ error: 'invoice tidak ditemukan' }, 404)
  }

  app.get('/:token', async (c) => {
    const f = await load(c)
    if (f instanceof Response) return f
    const view = invoiceView(f.invoice)
    const locked = paymentLocked(f.invoice.lockUntil, view.total, f.invoice.paid)
    return c.json({
      ...view,
      title: f.title,
      clientName: f.clientName,
      studio: f.studioName,
      logo: f.studioLogo,
      color: f.studioColor,
      payment: { accounts: f.accounts, qris: f.qrisVersion },
      gallery: locked || f.galleryClosed ? null : f.galleryToken,
      locked,
    } satisfies PublicInvoice)
  })

  const image = async (c: Context, key: string | null) => {
    const bytes = key ? await storage.get(key) : null
    const type = bytes ? sniffImageType(bytes) : null
    if (!bytes || !type) return c.json({ error: 'gambar tidak ditemukan' }, 404)
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' })
  }
  app.get('/:token/og', async (c) => {
    const f = await load(c)
    const invoice = f instanceof Response ? null : { number: invoiceView(f.invoice).number, title: f.title, studio: f.studioName }
    return c.html(invoicePreviewHtml(webOrigin, c.req.param('token'), invoice))
  })
  app.get('/:token/logo', async (c) => {
    const f = await load(c)
    return f instanceof Response ? f : image(c, f.studioLogo ? logoKey(f.studioId) : null)
  })
  app.get('/:token/qris', async (c) => {
    const f = await load(c)
    return f instanceof Response ? f : image(c, f.qrisVersion ? qrisKey(f.studioId) : null)
  })

  return app
}
