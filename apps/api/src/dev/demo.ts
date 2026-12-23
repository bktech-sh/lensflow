// Server demo: API sungguhan dengan data palsu di memori, untuk melihat dashboard dan halaman klien tanpa database,
// Drive, atau R2. Semua hilang saat dimatikan. JANGAN dipakai di produksi.
//   pnpm --filter @memora/api demo
import { crc32, deflateSync } from 'node:zlib'
import { serve } from '@hono/node-server'
import { getConnInfo } from '@hono/node-server/conninfo'
import { createApp } from '../app.js'
import { createMemoryAuthStore } from '../auth/memory-store.js'
import { hashPassword } from '../auth/password.js'
import { createRateLimiter } from '../auth/rate-limit.js'
import { secretKey } from '../auth/tokens.js'
import { createMemoryGalleryStore } from '../galleries/memory-store.js'
import { createGalleryProcessor } from '../galleries/processor.js'
import { createMemoryNotificationStore } from '../notifications/memory-store.js'
import { createNotifier } from '../notifications/notifier.js'
import { createDriveClient } from '../galleries/drive.js'
import { imageKey, memoryStorage } from '../storage/index.js'

if (process.env.NODE_ENV === 'production') throw new Error('demo tidak boleh dijalankan di produksi')

export const DEMO_EMAIL = 'demo@memora.test'
export const DEMO_PASSWORD = 'demo-password-memora'
const PORT = Number(process.env.PORT ?? 3918)
const WEB = (process.env.WEB_ORIGINS ?? 'http://localhost:5391').split(',').map((s) => s.trim())

// ---- gambar palsu: PNG bergradasi dengan nomor foto digambar sebagai digit tujuh segmen ----
function png(w: number, h: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y)
      raw.set([r, g, b], row + 1 + x * 3)
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
//   a
// f   b
//   g
// e   c
//   d
const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' }
function digitHit(ch: string, u: number, v: number): boolean {
  const on = SEG[ch] ?? ''
  const t = 0.14
  const inH = (y0: number) => u > 0.12 && u < 0.88 && v > y0 - t / 2 && v < y0 + t / 2
  const inV = (x0: number, y0: number, y1: number) => v > y0 && v < y1 && u > x0 - t / 2 && u < x0 + t / 2
  return (
    (on.includes('a') && inH(0.06)) || (on.includes('g') && inH(0.5)) || (on.includes('d') && inH(0.94)) ||
    (on.includes('f') && inV(0.1, 0.08, 0.5)) || (on.includes('b') && inV(0.9, 0.08, 0.5)) ||
    (on.includes('e') && inV(0.1, 0.5, 0.92)) || (on.includes('c') && inV(0.9, 0.5, 0.92))
  )
}
function fakePhoto(n: number, w: number, h: number): Buffer {
  const hue = (n * 47) % 360
  const hsl = (hh: number, s: number, l: number): [number, number, number] => {
    const a = s * Math.min(l, 1 - l)
    const f = (k: number) => Math.round(255 * (l - a * Math.max(-1, Math.min((k + hh / 30) % 12 - 3, 9 - ((k + hh / 30) % 12), 1))))
    return [f(0), f(8), f(4)]
  }
  const label = String(n + 1)
  const size = Math.min(w, h) * 0.34
  return png(w, h, (x, y) => {
    const base = hsl(hue, 0.55, 0.38 + 0.3 * (1 - y / h) * (0.6 + 0.4 * (x / w)))
    const cw = size * 0.62, gap = size * 0.18
    const total = label.length * cw + (label.length - 1) * gap
    const x0 = (w - total) / 2, y0 = (h - size) / 2
    if (y >= y0 && y < y0 + size) {
      const i = Math.floor((x - x0) / (cw + gap))
      const within = x - x0 - i * (cw + gap)
      if (i >= 0 && i < label.length && within >= 0 && within <= cw && digitHit(label[i]!, within / cw, (y - y0) / size)) return [255, 255, 255]
    }
    return base
  })
}

// ---- data ----
const authMem = createMemoryAuthStore([
  {
    id: '11111111-1111-4111-8111-111111111111', email: DEMO_EMAIL, name: 'Ari Demo', passwordHash: await hashPassword(DEMO_PASSWORD),
    googleSub: null, studioId: '22222222-2222-4222-8222-222222222222', studioName: 'Studio Cila',
  },
])
const mem = createMemoryGalleryStore()
mem.setStudioName('22222222-2222-4222-8222-222222222222', 'Studio Cila')
const storage = memoryStorage()
const STUDIO = '22222222-2222-4222-8222-222222222222'

const token = (i: number) => `demo-galeri-${i}-`.padEnd(40, 'x')
const ratios: Array<[number, number]> = [[3, 2], [2, 3], [1, 1], [3, 2], [4, 5], [3, 2], [16, 9], [2, 3]]

async function seed(i: number, title: string, count: number, opts: { maxSelect: number | null; failed?: number[]; processing?: number[]; status?: 'ready' | 'processing' }) {
  const g = await mem.store.insertGallery(STUDIO, { title, maxSelect: opts.maxSelect, clientToken: token(i) }, Array.from({ length: count }, (_, k) => `demo-${i}-${k}`))
  const photos = await mem.store.photosWithStatus(g.id, 'processing')
  for (const p of photos) {
    if (opts.processing?.includes(p.position)) continue
    if (opts.failed?.includes(p.position)) {
      await mem.store.updatePhoto(p.id, { status: 'failed', error: 'thumbnail HTTP 404' })
      continue
    }
    const [rw, rh] = ratios[p.position % ratios.length]!
    const wFull = rw >= rh ? 900 : Math.round((900 * rw) / rh)
    const hFull = rw >= rh ? Math.round((900 * rh) / rw) : 900
    const full = fakePhoto(p.position, wFull, hFull)
    const thumb = fakePhoto(p.position, Math.round(wFull / 2.25), Math.round(hFull / 2.25))
    await storage.put(imageKey(g.id, p.position, 'full'), full, 'image/png')
    await storage.put(imageKey(g.id, p.position, 'thumb'), thumb, 'image/png')
    await mem.store.updatePhoto(p.id, { status: 'ready', originalName: `IMG_${String(1000 + p.position)}.jpg`, width: wFull, height: hFull })
  }
  await mem.store.updateGallery(g.id, { status: opts.status ?? 'ready' })
  return g
}

const g1 = await seed(1, 'Wedding Cila & Bima', 28, { maxSelect: 10 })
await seed(2, 'Prewedding Taman', 12, { maxSelect: null, failed: [3, 9] })
await seed(3, 'Engagement (sedang diproses)', 8, { maxSelect: 5, processing: [5, 6, 7], status: 'processing' })
const g4 = await seed(4, 'Sesi Keluarga (akses ditutup)', 6, { maxSelect: null })
await mem.store.updateGallery(g4.id, { accessClosedAt: new Date() })
mem.pick(g1.id, [2, 5, 11], true)

const limiter = createRateLimiter()
const notifMem = createMemoryNotificationStore()
const emailSender = { send: async (e: { to: string; subject: string; text: string }) => void console.log(`[email demo] ke=${e.to} | ${e.subject}\n${e.text.split('\n').map((l) => '    ' + l).join('\n')}`) }
const notifier = createNotifier({
  store: notifMem.store,
  sender: emailSender,
  galleries: mem.store,
  appUrl: WEB[0]!,
  mergeDelayMs: 3000, // dipercepat agar terlihat di demo
})
notifier.start(1500)
const clientIp = (c: Parameters<typeof getConnInfo>[0]) => getConnInfo(c).remote.address ?? 'unknown'
const processor = createGalleryProcessor({ store: mem.store, storage, drive: createDriveClient({ fetchFn: async () => new Response('demo', { status: 500 }) }) })
// Data contoh untuk /admin (akun demo terdaftar sebagai admin).
const ago = (days: number) => new Date(Date.now() - days * 86_400_000)
const sample = ['Ari Moto', 'Studio Cila', 'Lensa Senja', 'Bima Foto', 'Kenang Studio', 'Potret Kota'].map((name, i) => ({
  id: `s${i}`, name, plan: (['unlimited', 'free', 'free', 'pro', 'free', 'free'] as const)[i]!, createdAt: ago([52, 33, 19, 9, 2, 0][i]!),
}))
const adminSource = {
  rows: async () => ({
    studios: sample,
    users: sample.map((s, i) => ({ studioId: s.id, email: `studio${i}@memora.test`, createdAt: s.createdAt })),
    galleries: [0, 0, 0, 1, 1, 1, 2, 3, 3].map((n, i) => ({ id: `g${i}`, studioId: `s${n}`, status: (i === 6 ? 'failed' : 'ready') as 'failed' | 'ready', createdAt: ago(i * 3), submittedAt: i % 3 === 0 ? ago(i) : null })),
    photoCounts: [210, 180, 90, 80, 120, 60, 0, 400, 350].map((count, i) => ({ galleryId: `g${i}`, count })),
  }),
  storageSizes: async () => new Map([46, 39, 20, 18, 26, 13, 0, 88, 77].map((mb, i) => [`galleries/g${i}`, mb * 1024 ** 2])),
}

const app = createApp({
  admin: { emails: [DEMO_EMAIL], source: adminSource, quotaBytes: 1024 ** 3 },
  pingDb: async () => true,
  webOrigins: WEB,
  galleries: { store: mem.store, processor, storage, limiter, folderSource: null },
  client: { store: mem.store, storage, limiter, clientIp, onSelectionSubmitted: notifier.selectionSubmitted },
  notifications: { store: notifMem.store, emailAvailable: true },
  auth: {
    store: authMem.store, google: null, emailSender, openSignup: process.env.OPEN_SIGNUP === 'true', jwtKey: secretKey('rahasia-demo-hanya-untuk-lokal-0123456789abcdef'),
    cookieSecure: false, webOrigins: WEB, limiter, clientIp,
  },
})

serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, () => {
  console.log(`DEMO API di http://localhost:${PORT} (data palsu di memori)`)
  console.log(`  login dashboard : ${DEMO_EMAIL} / ${DEMO_PASSWORD}`)
  for (const i of [1, 2, 3, 4]) console.log(`  link klien ${i}    : ${WEB[0]}/s/${token(i)}`)
})
