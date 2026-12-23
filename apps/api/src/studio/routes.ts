import { randomBytes } from 'node:crypto'
import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { MAX_LOGO_BYTES, paymentAccountsInput, studioColorInput, type PaymentSettings, type StudioLogo } from '@memora/shared'
import type { AuthEnv } from '../auth/routes.js'
import type { GalleryStore } from '../galleries/store.js'
import { logoKey, paymentPrefix, qrisKey, sniffImageType, studioPrefix, type Storage } from '../storage/index.js'

export interface StudioRouteDeps {
  store: Pick<GalleryStore, 'getStudioLogo' | 'setStudioLogo' | 'getStudioColor' | 'setStudioColor' | 'getPayment' | 'setPaymentAccounts' | 'setQris'>
  storage: Storage
  authenticate: MiddlewareHandler<AuthEnv>
}

/** Logo dan warna tema studio. studioId selalu dari pengguna yang login, tidak pernah dari body atau URL. */
export function createStudioRoutes({ store, storage, authenticate }: StudioRouteDeps) {
  const app = new Hono<AuthEnv>()
  app.use('*', authenticate)
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  const view = async (studioId: string): Promise<StudioLogo> => ({
    version: await store.getStudioLogo(studioId),
    color: await store.getStudioColor(studioId),
  })

  app.get('/', async (c) => c.json(await view(c.get('auth').studioId)))

  app.put('/color', bodyLimit({ maxSize: 1024 }), async (c) => {
    const body = studioColorInput.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'warna harus berupa kode #rrggbb' }, 400)
    const { studioId } = c.get('auth')
    await store.setStudioColor(studioId, body.data.color)
    return c.json(await view(studioId))
  })

  app.get('/logo', async (c) => {
    const { studioId } = c.get('auth')
    const bytes = (await store.getStudioLogo(studioId)) ? await storage.get(logoKey(studioId)) : null
    const type = bytes ? sniffImageType(bytes) : null
    if (!bytes || !type) return c.json({ error: 'logo tidak ditemukan' }, 404)
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type })
  })

  app.put('/logo', bodyLimit({ maxSize: MAX_LOGO_BYTES, onError: (c) => c.json({ error: 'logo terlalu besar' }, 413) }), async (c) => {
    const bytes = Buffer.from(await c.req.arrayBuffer())
    // Jenis ditentukan dari isi berkas, bukan dari header. SVG sengaja ditolak karena bisa memuat script.
    const type = sniffImageType(bytes)
    if (!type) return c.json({ error: 'logo harus PNG, JPG, atau WebP' }, 400)
    const { studioId } = c.get('auth')
    await storage.put(logoKey(studioId), bytes, type)
    await store.setStudioLogo(studioId, randomBytes(6).toString('hex'))
    return c.json(await view(studioId))
  })

  app.delete('/logo', async (c) => {
    const { studioId } = c.get('auth')
    await store.setStudioLogo(studioId, null)
    await storage.deletePrefix(studioPrefix(studioId))
    return c.json(await view(studioId))
  })

  // Info pembayaran studio, tampil di invoice. QRIS diperlakukan seperti logo: jenis dibaca dari isinya.
  const payment = async (studioId: string): Promise<PaymentSettings> => store.getPayment(studioId)

  app.get('/payment', async (c) => c.json(await payment(c.get('auth').studioId)))
  app.put('/payment', bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const body = paymentAccountsInput.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'data rekening tidak valid' }, 400)
    const { studioId } = c.get('auth')
    await store.setPaymentAccounts(studioId, body.data.accounts)
    return c.json(await payment(studioId))
  })
  app.get('/qris', async (c) => {
    const { studioId } = c.get('auth')
    const bytes = (await store.getPayment(studioId)).qris ? await storage.get(qrisKey(studioId)) : null
    const type = bytes ? sniffImageType(bytes) : null
    if (!bytes || !type) return c.json({ error: 'QRIS tidak ditemukan' }, 404)
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': type })
  })
  app.put('/qris', bodyLimit({ maxSize: MAX_LOGO_BYTES, onError: (c) => c.json({ error: 'gambar terlalu besar' }, 413) }), async (c) => {
    const bytes = Buffer.from(await c.req.arrayBuffer())
    const type = sniffImageType(bytes)
    if (!type) return c.json({ error: 'QRIS harus PNG, JPG, atau WebP' }, 400)
    const { studioId } = c.get('auth')
    await storage.put(qrisKey(studioId), bytes, type)
    await store.setQris(studioId, randomBytes(6).toString('hex'))
    return c.json(await payment(studioId))
  })
  app.delete('/qris', async (c) => {
    const { studioId } = c.get('auth')
    await store.setQris(studioId, null)
    await storage.deletePrefix(paymentPrefix(studioId))
    return c.json(await payment(studioId))
  })

  return app
}
