import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { setNotificationSettingsInput, type NotificationSettings } from '@lensaflow/shared'
import type { AuthEnv } from '../auth/routes.js'
import type { NotificationStore } from './store.js'

export interface NotificationRouteDeps {
  store: NotificationStore
  /** True bila server punya pengirim email. Dipakai UI untuk memberi tahu bahwa saklar belum berefek. */
  emailAvailable: boolean
  authenticate: MiddlewareHandler<AuthEnv>
}

/** Pengaturan notifikasi. studioId selalu dari pengguna yang login (dimuat dari database), tidak pernah dari body atau URL. */
export function createNotificationRoutes({ store, emailAvailable, authenticate }: NotificationRouteDeps) {
  const app = new Hono<AuthEnv>()
  app.use('*', authenticate)
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  const view = async (studioId: string): Promise<NotificationSettings> => ({ email: await store.getNotifyEmail(studioId), available: emailAvailable })

  app.get('/', async (c) => c.json(await view(c.get('auth').studioId)))

  app.put('/', bodyLimit({ maxSize: 4 * 1024, onError: (c) => c.json({ error: 'permintaan terlalu besar' }, 413) }), async (c) => {
    const parsed = setNotificationSettingsInput.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'permintaan tidak valid' }, 400)
    const { studioId } = c.get('auth')
    await store.setNotifyEmail(studioId, parsed.data.email)
    return c.json(await view(studioId))
  })

  return app
}
