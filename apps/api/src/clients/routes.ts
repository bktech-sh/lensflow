import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { clientInput, type StudioClient } from '@memora/shared'
import type { AuthEnv } from '../auth/routes.js'
import type { GalleryStore } from '../galleries/store.js'

/** Daftar klien milik studio. Semua akses dibatasi studio dari sesi login, tidak pernah dari input. */
export function createClientBookRoutes({ store, authenticate }: { store: GalleryStore; authenticate: MiddlewareHandler<AuthEnv> }) {
  const app = new Hono<AuthEnv>()
  app.use('*', authenticate)
  app.use('*', bodyLimit({ maxSize: 4 * 1024, onError: (c) => c.json({ error: 'permintaan terlalu besar' }, 413) }))
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  const notFound = { error: 'klien tidak ditemukan' }
  const idParam = z.uuid()

  app.get('/', async (c) => c.json((await store.listClients(c.get('auth').studioId)) satisfies StudioClient[]))

  app.post('/', async (c) => {
    const parsed = clientInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'data klien tidak valid' }, 400)
    const row = await store.insertClient(c.get('auth').studioId, parsed.data)
    return c.json({ ...row, galleries: 0 } satisfies StudioClient, 201)
  })

  app.put('/:id', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const parsed = clientInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'data klien tidak valid' }, 400)
    const ok = id.success && (await store.updateClient(c.get('auth').studioId, id.data, parsed.data))
    return ok ? c.body(null, 204) : c.json(notFound, 404)
  })

  app.delete('/:id', async (c) => {
    const id = idParam.safeParse(c.req.param('id'))
    const ok = id.success && (await store.deleteClient(c.get('auth').studioId, id.data))
    return ok ? c.body(null, 204) : c.json(notFound, 404)
  })

  return app
}
