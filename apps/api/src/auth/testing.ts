import { createApp } from '../app.js'
import { createMemoryAuthStore } from './memory-store.js'
import { createRateLimiter } from './rate-limit.js'
import { secretKey } from './tokens.js'
import { createDriveClient, type FetchFn } from '../galleries/drive.js'
import { createMemoryGalleryStore } from '../galleries/memory-store.js'
import { createGalleryProcessor } from '../galleries/processor.js'
import { memoryStorage } from '../storage/index.js'
import { createMemoryNotificationStore } from '../notifications/memory-store.js'
import { createNotifier } from '../notifications/notifier.js'
import type { Email, EmailSender } from '../notifications/email.js'
import type { GoogleVerifier } from './google.js'
import type { UserRecord } from './store.js'

/** Perangkat uji: app lengkap dengan penyimpanan di memori dan jam yang bisa dimajukan. */
export function makeTestApp(opts: { users?: UserRecord[]; openSignup?: boolean; google?: GoogleVerifier | null; googleFactory?: (clock: { t: Date }) => GoogleVerifier; jwtSecret?: string; pingDb?: () => Promise<boolean>; driveFetch?: FetchFn; driveApiKey?: string | null; emailSender?: EmailSender | null; onSelectionSubmitted?: (e: { studioId: string; galleryId: string }) => Promise<void> | void; admin?: Parameters<typeof createApp>[0]['admin'] } = {}) {
  const mem = createMemoryAuthStore(opts.users ?? [])
  const clock = { t: new Date('2026-12-22T00:00:00Z') }
  const google = opts.googleFactory ? opts.googleFactory(clock) : (opts.google ?? null)
  const galleryMem = createMemoryGalleryStore()
  const storage = memoryStorage()
  const limiter = createRateLimiter(() => clock.t.getTime())
  const driveApiKey = opts.driveApiKey ?? null
  const processor = createGalleryProcessor({
    store: galleryMem.store,
    storage,
    drive: createDriveClient({ fetchFn: opts.driveFetch ?? (async () => new Response('tidak dipakai', { status: 500 })), retryDelayMs: 0 }),
    log: () => undefined,
  })
  const notifMem = createMemoryNotificationStore()
  const sentEmails: Email[] = []
  const sender: EmailSender | null = opts.emailSender === undefined ? { send: async (e) => void sentEmails.push(e) } : opts.emailSender
  const notifier = createNotifier({ store: notifMem.store, sender, galleries: galleryMem.store, appUrl: 'https://app.test', now: () => clock.t, log: () => {} })
  const app = createApp({
    galleries: { store: galleryMem.store, processor, storage, log: () => {}, limiter, folderSource: driveApiKey ? { apiKey: driveApiKey, fetchFn: opts.driveFetch ?? fetch } : null },
    client: { store: galleryMem.store, storage, limiter, clientIp: () => '203.0.113.7', now: () => clock.t, onSelectionSubmitted: opts.onSelectionSubmitted ?? notifier.selectionSubmitted },
    notifications: { store: notifMem.store, emailAvailable: sender !== null },
    pingDb: opts.pingDb ?? (async () => true),
    ...(opts.admin ? { admin: opts.admin } : {}),
    webOrigins: ['http://localhost:5391'],
    auth: {
      store: mem.store,
      google,
      openSignup: opts.openSignup,
      emailSender: sender,
      jwtKey: secretKey(opts.jwtSecret ?? 'rahasia-uji-yang-panjang-sekali-0123456789'),
      cookieSecure: false,
      webOrigins: ['http://localhost:5391'],
      limiter,
      clientIp: () => '203.0.113.7',
      now: () => clock.t,
    },
  })
  const advance = (ms: number) => {
    clock.t = new Date(clock.t.getTime() + ms)
  }
  return { app, mem, clock, advance, galleryMem, storage, processor, notifMem, notifier, sentEmails }
}

export const ORIGIN = 'http://localhost:5391'

export function post(app: ReturnType<typeof makeTestApp>['app'], path: string, body?: unknown, headers: Record<string, string> = {}) {
  return app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

/** Ambil nilai cookie dari header Set-Cookie. */
export function cookieOf(res: Response, name: string): string | null {
  for (const line of res.headers.getSetCookie()) {
    const m = new RegExp(`^${name}=([^;]*)`).exec(line)
    if (m) return m[1] ?? null
  }
  return null
}
