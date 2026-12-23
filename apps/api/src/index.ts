import { serve } from '@hono/node-server'
import { getConnInfo } from '@hono/node-server/conninfo'
import { sql } from 'drizzle-orm'
import type { Context } from 'hono'
import { createDrizzleAdminSource } from './admin/store.js'
import { createApp } from './app.js'
import { createDrizzleAuthStore } from './auth/drizzle-store.js'
import { createGoogleVerifier } from './auth/google.js'
import { createRateLimiter } from './auth/rate-limit.js'
import { secretKey } from './auth/tokens.js'
import { createDb } from './db/client.js'
import { loadEnv } from './env.js'
import { createDrizzleGalleryStore } from './galleries/drizzle-store.js'
import { createDriveClient } from './galleries/drive.js'
import { createGalleryProcessor } from './galleries/processor.js'
import { createResendSender } from './notifications/email.js'
import { createDrizzleNotificationStore } from './notifications/drizzle-store.js'
import { createNotifier } from './notifications/notifier.js'
import { createStorage } from './storage/index.js'

const env = loadEnv()
const { db, close } = createDb(env.DATABASE_URL)

/** Di belakang proxy tepercaya: entri paling kanan X-Forwarded-For ditambahkan proxy kita, jadi tidak bisa dipalsukan klien. */
function clientIp(c: Context): string {
  if (env.TRUST_PROXY) {
    const last = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()
    if (last) return last
  }
  return getConnInfo(c).remote.address ?? 'unknown'
}

const storage = createStorage(env)
await storage.check() // gagal cepat bila bucket atau folder tidak bisa dipakai
console.log(`gambar disimpan di ${storage.describe}`)

const galleryStore = createDrizzleGalleryStore(db)
const interrupted = await galleryStore.failInterrupted().catch(() => {
  console.error('Tidak bisa terhubung ke database. Periksa DATABASE_URL dan pastikan migrasi sudah dijalankan.')
  process.exit(1)
})
if (interrupted.galleries > 0) console.warn(`${interrupted.galleries} galeri yang terputus saat restart ditandai gagal`)
const processor = createGalleryProcessor({ store: galleryStore, storage, drive: createDriveClient() })

const limiter = createRateLimiter()

const emailSender = env.RESEND_API_KEY && env.EMAIL_FROM ? createResendSender({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM }) : null
console.log(emailSender ? 'notifikasi email aktif' : 'notifikasi email nonaktif (RESEND_API_KEY dan EMAIL_FROM kosong)')
const notificationStore = createDrizzleNotificationStore(db)
const notifier = createNotifier({ store: notificationStore, sender: emailSender, galleries: galleryStore, appUrl: env.WEB_ORIGINS[0] ?? 'http://localhost:5391' })
const stopNotifier = env.NOTIFIER ? notifier.start() : () => {}
if (!env.NOTIFIER) console.log('antrean notifikasi tidak diproses di sini (NOTIFIER=false)')

const app = createApp({
  galleries: { store: galleryStore, processor, storage, limiter, folderSource: env.DRIVE_API_KEY ? { apiKey: env.DRIVE_API_KEY } : null },
  client: { store: galleryStore, storage, limiter, clientIp, onSelectionSubmitted: notifier.selectionSubmitted },
  notifications: { store: notificationStore, emailAvailable: emailSender !== null },
  webOrigins: env.WEB_ORIGINS,
  admin: {
    emails: env.ADMIN_EMAILS,
    source: createDrizzleAdminSource(db, env.S3_BUCKET),
    quotaBytes: env.STORAGE_QUOTA_GB ? env.STORAGE_QUOTA_GB * 1024 ** 3 : null,
  },
  pingDb: async () => {
    await db.execute(sql`select 1`)
    return true
  },
  auth: {
    store: createDrizzleAuthStore(db),
    google: env.GOOGLE_CLIENT_ID ? createGoogleVerifier(env.GOOGLE_CLIENT_ID) : null,
    openSignup: env.OPEN_SIGNUP,
    emailSender,
    jwtKey: secretKey(env.JWT_SECRET),
    cookieSecure: env.COOKIE_SECURE,
    webOrigins: env.WEB_ORIGINS,
    limiter,
    clientIp,
  },
})

const server = serve({ fetch: app.fetch, port: env.PORT }, (i) => console.log(`api di http://localhost:${i.port}`))

const stop = () => {
  stopNotifier()
  server.close(() => processor.idle().then(close).finally(() => process.exit(0)))
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
