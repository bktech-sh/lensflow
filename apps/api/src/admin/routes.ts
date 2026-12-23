import { Hono, type Context, type MiddlewareHandler } from 'hono'
import type { AuthEnv } from '../auth/routes.js'
import type { AdminSource } from './store.js'
import { summarize } from './summary.js'

export interface AdminRouteDeps {
  /** Email yang boleh masuk, huruf kecil (env ADMIN_EMAILS). */
  emails: string[]
  source: AdminSource
  quotaBytes: number | null
  authenticate: MiddlewareHandler<AuthEnv>
  clientIp: (c: Context) => string
  now?: () => Date
  log?: (line: string) => void
}

/**
 * Ringkasan lintas studio, hanya untuk admin. Email diambil dari akun di database, bukan dari token atau permintaan.
 * Akun lain mendapat 404 yang sama dengan alamat yang tidak ada.
 */
export function createAdminRoutes({ emails, source, quotaBytes, authenticate, clientIp, now = () => new Date(), log = console.log }: AdminRouteDeps) {
  const app = new Hono<AuthEnv>()
  const allowed = new Set(emails)

  app.use('*', authenticate)
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    const { user, userId } = c.get('auth')
    if (!allowed.has(user.email.toLowerCase())) {
      log(`[admin] ditolak user=${userId} ip=${clientIp(c)}`)
      return c.json({ error: 'tidak ditemukan' }, 404)
    }
    await next()
  })

  app.get('/overview', async (c) => {
    log(`[admin] dibuka user=${c.get('auth').userId} ip=${clientIp(c)}`)
    const [rows, sizes] = await Promise.all([source.rows(), source.storageSizes()])
    return c.json(summarize(rows, sizes, quotaBytes, now()))
  })

  return app
}
