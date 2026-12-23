// Menjalankan migrasi asli dan store Drizzle asli di atas Postgres sungguhan (PGlite, berjalan di proses tes).
// Ini yang membuktikan SQL-nya benar: filter studio_id, hitungan, transaksi rotasi token, dan RLS.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateKeyPair, SignJWT } from 'jose'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { authSession, galleryCreated } from '@memora/shared'
import { createApp } from '../app.js'
import { createDrizzleAuthStore } from '../auth/drizzle-store.js'
import { createGoogleVerifier } from '../auth/google.js'
import { generateInviteCode, hashInviteCode, normalizeInviteCode } from '../auth/invites.js'
import { hashPassword } from '../auth/password.js'
import { createRateLimiter } from '../auth/rate-limit.js'
import { secretKey } from '../auth/tokens.js'
import { createDriveClient } from '../galleries/drive.js'
import { createDrizzleGalleryStore } from '../galleries/drizzle-store.js'
import { createGalleryProcessor } from '../galleries/processor.js'
import { createDrizzleNotificationStore } from '../notifications/drizzle-store.js'
import { createNotifier } from '../notifications/notifier.js'
import { memoryStorage } from '../storage/index.js'
import type { Db } from './client.js'
import * as schema from './schema.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const PASSWORD = 'kata-sandi-benar-123'

let pg: PGlite
let db: Db
let studioA: string, studioB: string, userA: string, userB: string

beforeAll(async () => {
  pg = new PGlite()
  const pdb = drizzle(pg, { schema })
  await migrate(pdb, { migrationsFolder: path.resolve(here, '../../drizzle') })
  db = pdb as unknown as Db
  const hash = await hashPassword(PASSWORD)
  const [a, b] = await db.insert(schema.studios).values([{ slug: 'a', name: 'Studio A', plan: 'unlimited' }, { slug: 'b', name: 'Studio B', plan: 'unlimited' }]).returning()
  studioA = a!.id
  studioB = b!.id
  const [ua, ub] = await db
    .insert(schema.users)
    .values([
      { studioId: studioA, email: 'a@studio.test', name: 'A', passwordHash: hash },
      { studioId: studioB, email: 'b@studio.test', name: 'B', passwordHash: hash },
    ])
    .returning()
  userA = ua!.id
  userB = ub!.id
}, 60_000)
afterAll(() => pg.close())

describe('migrasi', () => {
  it('semua tabel memakai RLS tanpa policy (Data API Supabase menolak semua akses)', async () => {
    const rows = (await db.execute(sql`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`)) as unknown as { rows: Array<{ relname: string; relrowsecurity: boolean }> }
    const tables = rows.rows.filter((r) => !r.relname.startsWith('__'))
    expect(tables.map((t) => t.relname).sort()).toEqual(['galleries', 'invite_codes', 'notifications', 'photos', 'refresh_tokens', 'selections', 'studios', 'users'])
    for (const t of tables) expect(t.relrowsecurity, t.relname).toBe(true)
    const policies = (await db.execute(sql`select count(*)::int as n from pg_policies`)) as unknown as { rows: Array<{ n: number }> }
    expect(policies.rows[0]!.n).toBe(0)
  })
})

describe('AuthStore (SQL asli)', () => {
  it('userByEmail menggabungkan nama studio; email beda huruf tidak cocok (aplikasi yang menormalkan)', async () => {
    const s = createDrizzleAuthStore(db)
    expect(await s.userByEmail('a@studio.test')).toMatchObject({ id: userA, studioId: studioA, studioName: 'Studio A' })
    expect(await s.userByEmail('tidak@ada.test')).toBeNull()
  })

  it('linkGoogleSub hanya berhasil sekali per akun, dan sub yang sama tidak bisa dipakai dua akun', async () => {
    const s = createDrizzleAuthStore(db)
    expect(await s.linkGoogleSub(userA, 'sub-1')).toBe(true)
    expect(await s.linkGoogleSub(userA, 'sub-2')).toBe(false)
    expect((await s.userByGoogleSub('sub-1'))?.id).toBe(userA)
    await expect(s.linkGoogleSub(userB, 'sub-1')).rejects.toThrow() // indeks unik users_google_sub_uq
  })

  it('rotateRefresh atomik: hanya satu dari dua rotasi bersamaan yang menang', async () => {
    const s = createDrizzleAuthStore(db)
    const family = crypto.randomUUID()
    const exp = new Date(Date.now() + 3600_000)
    await s.createRefresh({ userId: userA, tokenHash: 'h-old', familyId: family, expiresAt: exp })
    const old = (await s.refreshByHash('h-old'))!
    const [r1, r2] = await Promise.all([
      s.rotateRefresh(old.id, { userId: userA, tokenHash: 'h-new-1', familyId: family, expiresAt: exp }, new Date()),
      s.rotateRefresh(old.id, { userId: userA, tokenHash: 'h-new-2', familyId: family, expiresAt: exp }, new Date()),
    ])
    expect([r1, r2].filter(Boolean)).toHaveLength(1)
    // pemenang punya token baru; yang kalah tidak meninggalkan token yatim
    const created = [await s.refreshByHash('h-new-1'), await s.refreshByHash('h-new-2')].filter(Boolean)
    expect(created).toHaveLength(1)
    await s.revokeFamily(family, new Date())
    expect((await s.refreshByHash('h-new-1'))?.revokedAt ?? (await s.refreshByHash('h-new-2'))?.revokedAt).toBeTruthy()
  })
})

describe('GalleryStore (SQL asli)', () => {
  it('menghitung foto dan pilihan per galeri, dan terkunci per studio', async () => {
    const s = createDrizzleGalleryStore(db)
    const g1 = await s.insertGallery(studioA, { title: 'G1', maxSelect: 5, clientToken: 'a'.repeat(32) }, ['d0', 'd1', 'd2'])
    const g2 = await s.insertGallery(studioB, { title: 'Milik B', maxSelect: null, clientToken: 'b'.repeat(32) }, ['x0'])

    const photos = await s.photosWithStatus(g1.id, 'processing')
    expect(photos.map((p) => p.position)).toEqual([0, 1, 2])
    await s.updatePhoto(photos[0]!.id, { status: 'ready', originalName: 'IMG_1.jpg', width: 10, height: 20, objectKeyFull: 'k', objectKeyThumb: 'kt' })
    await s.updatePhoto(photos[1]!.id, { status: 'failed', error: 'gagal' })
    await db.insert(schema.selections).values([{ galleryId: g1.id, photoId: photos[0]!.id }, { galleryId: g1.id, photoId: photos[2]!.id }])

    const listA = await s.listForStudio(studioA)
    expect(listA).toHaveLength(1)
    expect(listA[0]).toMatchObject({ id: g1.id, total: 3, ready: 1, failed: 1 })
    expect(listA[0]!.selectedPositions.sort()).toEqual([0, 2])

    expect((await s.listForStudio(studioB)).map((g) => g.id)).toEqual([g2.id])

    // isolasi: studio B tidak bisa mengambil galeri A, bahkan dengan ID yang benar
    expect(await s.getForStudio(studioB, g1.id)).toBeNull()
    const full = await s.getForStudio(studioA, g1.id)
    expect(full?.photos.map((p) => [p.position, p.status, p.originalName])).toEqual([[0, 'ready', 'IMG_1.jpg'], [1, 'failed', null], [2, 'processing', null]])
    expect(full?.selectedPositions.sort()).toEqual([0, 2])
  })

  it('menyimpan folder asal galeri; galeri Picker tetap null', async () => {
    const s = createDrizzleGalleryStore(db)
    const link = await s.insertGallery(studioA, { title: 'Link', maxSelect: null, clientToken: 'l'.repeat(32), sourceFolderId: 'folder-1' }, ['p0'])
    const picker = await s.insertGallery(studioA, { title: 'Picker', maxSelect: null, clientToken: 'm'.repeat(32) }, ['p0'])
    expect((await s.getForStudio(studioA, link.id))?.gallery.sourceFolderId).toBe('folder-1')
    expect((await s.getForStudio(studioA, picker.id))?.gallery.sourceFolderId).toBeNull()
  })

  it('requeueFailedPhotos dan failInterrupted', async () => {
    const s = createDrizzleGalleryStore(db)
    const g = await s.insertGallery(studioA, { title: 'G3', maxSelect: null, clientToken: 'c'.repeat(32) }, ['p0', 'p1'])
    const [p0, p1] = await s.photosWithStatus(g.id, 'processing')
    await s.updatePhoto(p0!.id, { status: 'failed', error: 'x' })
    expect(await s.requeueFailedPhotos(g.id)).toBe(1)
    expect((await s.photosWithStatus(g.id, 'processing')).map((p) => p.id).sort()).toEqual([p0!.id, p1!.id].sort())

    const res = await s.failInterrupted()
    expect(res.photos).toBeGreaterThanOrEqual(2)
    expect((await s.getForStudio(studioA, g.id))?.gallery).toMatchObject({ status: 'failed' })
    expect(await s.photosWithStatus(g.id, 'processing')).toEqual([])
  })

  it('token klien harus unik', async () => {
    const s = createDrizzleGalleryStore(db)
    await expect(s.insertGallery(studioB, { title: 'dup', maxSelect: null, clientToken: 'a'.repeat(32) }, ['z'])).rejects.toThrow()
    // transaksi dibatalkan: tidak ada galeri atau foto yatim
    expect((await s.listForStudio(studioB)).some((g) => g.title === 'dup')).toBe(false)
  })
})

describe('Pilihan klien (SQL asli)', () => {
  it('getByClientToken memuat studio, foto, dan pilihan; token asing null', async () => {
    const s = createDrizzleGalleryStore(db)
    const g = await s.insertGallery(studioA, { title: 'Klien', maxSelect: 2, clientToken: 'k'.repeat(32) }, ['a', 'b', 'c'])
    const ps = await s.photosWithStatus(g.id, 'processing')
    await s.updatePhoto(ps[0]!.id, { status: 'ready', width: 4, height: 3 })
    await s.updatePhoto(ps[1]!.id, { status: 'ready' })
    await s.updatePhoto(ps[2]!.id, { status: 'failed', error: 'x' })
    const found = await s.getByClientToken('k'.repeat(32))
    expect(found?.studioName).toBe('Studio A')
    expect(found?.gallery.id).toBe(g.id)
    expect(found?.photos.map((p) => p.status)).toEqual(['ready', 'ready', 'failed'])
    expect(await s.getByClientToken('t'.repeat(32))).toBeNull()
  })

  it('replaceSelection mengganti seluruh pilihan, hanya foto siap milik galeri itu, dan atomik', async () => {
    const s = createDrizzleGalleryStore(db)
    const g = (await s.getByClientToken('k'.repeat(32)))!.gallery
    const other = await s.insertGallery(studioA, { title: 'Lain', maxSelect: null, clientToken: 'o'.repeat(32) }, ['z'])
    const otherPhoto = (await s.photosWithStatus(other.id, 'processing'))[0]!
    await s.updatePhoto(otherPhoto.id, { status: 'ready' })

    expect(await s.replaceSelection(g.id, [1, 0, 2, 99], new Date())).toEqual([0, 1]) // 2 gagal, 99 tidak ada
    expect((await s.getByClientToken('k'.repeat(32)))!.selectedPositions.sort()).toEqual([0, 1])
    expect(await s.replaceSelection(g.id, [1], new Date())).toEqual([1])
    expect((await s.getByClientToken('k'.repeat(32)))!.selectedPositions).toEqual([1])
    // galeri lain tidak tersentuh
    expect((await s.getByClientToken('o'.repeat(32)))!.selectedPositions).toEqual([])
    expect(await s.replaceSelection(g.id, [], new Date())).toEqual([])
    expect((await s.getByClientToken('k'.repeat(32)))!.selectedPositions).toEqual([])
  })

  it('submitSelection mencatat waktu dan posisi yang dikirim', async () => {
    const s = createDrizzleGalleryStore(db)
    const g = (await s.getByClientToken('k'.repeat(32)))!.gallery
    await s.replaceSelection(g.id, [0, 1], new Date())
    const at = new Date('2026-12-22T03:00:00Z')
    expect(await s.submitSelection(g.id, at)).toEqual([0, 1])
    const after = (await s.getByClientToken('k'.repeat(32)))!.gallery
    expect(after.submittedAt?.toISOString()).toBe(at.toISOString())
    expect(after.submittedPositions).toEqual([0, 1])
  })
})

describe('Tutup akses (SQL asli)', () => {
  it('accessClosedAt tersimpan dan terbaca lewat token, lalu bisa dikosongkan lagi', async () => {
    const s = createDrizzleGalleryStore(db)
    const g = await s.insertGallery(studioA, { title: 'Tutup', maxSelect: null, clientToken: 'w'.repeat(32) }, ['a'])
    // Galeri 'processing' dihitung ke batas per studio di alur HTTP di bawah; tandai selesai supaya tidak ikut terhitung.
    await s.updateGallery(g.id, { status: 'ready' })
    expect((await s.getByClientToken('w'.repeat(32)))!.gallery.accessClosedAt).toBeNull()
    const at = new Date('2026-12-22T04:00:00Z')
    await s.updateGallery(g.id, { accessClosedAt: at })
    expect((await s.getByClientToken('w'.repeat(32)))!.gallery.accessClosedAt?.toISOString()).toBe(at.toISOString())
    expect((await s.listForStudio(studioA)).find((x) => x.id === g.id)?.accessClosedAt?.toISOString()).toBe(at.toISOString())
    await s.updateGallery(g.id, { accessClosedAt: null })
    expect((await s.getByClientToken('w'.repeat(32)))!.gallery.accessClosedAt).toBeNull()
  })
})

describe('Pengaturan akun (SQL asli)', () => {
  // Studio dan pengguna khusus tes ini, supaya tes lain (yang login sebagai A dan B) tidak ikut berubah.
  const mk = async (slug: string) => {
    const [st] = await db.insert(schema.studios).values({ slug, name: `Studio ${slug}` }).returning()
    const [u] = await db.insert(schema.users).values({ studioId: st!.id, email: `${slug}@studio.test`, name: slug, passwordHash: 'hash-lama' }).returning()
    return { studio: st!.id, user: u!.id }
  }
  const nameOf = async (table: 'users' | 'studios', id: string) => (await pg.query<{ name: string }>(`select name from ${table} where id = $1`, [id])).rows[0]!.name

  it('updateProfile mengubah nama pengguna dan studionya sendiri saja', async () => {
    const s = createDrizzleAuthStore(db)
    const c = await mk('pc')
    const d = await mk('pd')
    expect(await s.updateProfile(c.user, { name: 'Ari Baru', studioName: 'Studio C Baru' })).toBe(true)
    expect(await nameOf('users', c.user)).toBe('Ari Baru')
    expect(await nameOf('studios', c.studio)).toBe('Studio C Baru')
    expect(await nameOf('users', d.user)).toBe('pd') // studio dan pengguna lain utuh
    expect(await nameOf('studios', d.studio)).toBe('Studio pd')
    expect((await s.userById(c.user))!.studioName).toBe('Studio C Baru')
    expect(await s.updateProfile('99999999-9999-4999-8999-999999999999', { name: 'x', studioName: 'y' })).toBe(false)
  })

  it('nama studio baru langsung terlihat di data halaman klien (join ke tabel studios)', async () => {
    const auth = createDrizzleAuthStore(db)
    const galleries = createDrizzleGalleryStore(db)
    const c = await mk('pg')
    const g = await galleries.insertGallery(c.studio, { title: 'G', maxSelect: null, clientToken: 'p'.repeat(32) }, ['a'])
    await galleries.updateGallery(g.id, { status: 'ready' })
    expect((await galleries.getByClientToken('p'.repeat(32)))!.studioName).toBe('Studio pg')
    await auth.updateProfile(c.user, { name: 'x', studioName: 'Nama Baru' })
    expect((await galleries.getByClientToken('p'.repeat(32)))!.studioName).toBe('Nama Baru')
  })

  it('changePassword mengganti hash dan mencabut semua refresh token pengguna itu saja', async () => {
    const s = createDrizzleAuthStore(db)
    const c = await mk('pe')
    const d = await mk('pf')
    const exp = new Date(Date.now() + 3_600_000)
    const fam = (n: number) => `0000000${n}-0000-4000-8000-000000000000`
    await s.createRefresh({ userId: c.user, tokenHash: 'ha1', familyId: fam(1), expiresAt: exp })
    await s.createRefresh({ userId: c.user, tokenHash: 'ha2', familyId: fam(2), expiresAt: exp })
    await s.createRefresh({ userId: d.user, tokenHash: 'hb1', familyId: fam(3), expiresAt: exp })
    expect(await s.changePassword(c.user, 'hash-baru', new Date())).toBe(true)
    expect((await s.userById(c.user))!.passwordHash).toBe('hash-baru')
    expect((await s.refreshByHash('ha1'))!.revokedAt).not.toBeNull()
    expect((await s.refreshByHash('ha2'))!.revokedAt).not.toBeNull()
    expect((await s.refreshByHash('hb1'))!.revokedAt).toBeNull() // pengguna lain utuh
    expect((await s.userById(d.user))!.passwordHash).toBe('hash-lama')
    expect(await s.changePassword('99999999-9999-4999-8999-999999999999', 'x', new Date())).toBe(false)
  })
})

describe('Notifikasi (SQL asli)', () => {
  // claimDue memang global (pekerja mengambil dari studio mana pun), jadi tiap tes mulai dari antrean kosong.
  beforeEach(async () => {
    await pg.exec('delete from notifications')
  })
  const mkStudio = async (slug: string) => {
    const [st] = await db.insert(schema.studios).values({ slug, name: `Studio ${slug}` }).returning()
    return st!.id
  }
  const T0 = new Date('2026-12-22T00:00:00Z')
  const at = (ms: number) => new Date(T0.getTime() + ms)
  const statusOf = async (id: string) => (await pg.query<{ status: string; attempts: number; last_error: string | null }>('select status, attempts, last_error from notifications where id = $1', [id])).rows[0]!

  it('enqueue: hanya satu pesan terbuka per dedupe_key (indeks unik parsial), dan boleh lagi setelah selesai', async () => {
    const s = createDrizzleNotificationStore(db)
    const studio = await mkStudio('n1')
    const n = (key: string) => ({ studioId: studio, kind: 'selection_submitted' as const, dedupeKey: key, payload: { galleryId: 'g' }, runAt: T0 })
    expect(await s.enqueue(n('k1'))).toBe(true)
    expect(await s.enqueue(n('k1'))).toBe(false) // digabung
    expect(await s.enqueue(n('k2'))).toBe(true) // kunci lain tidak terpengaruh
    const [first] = await s.claimDue(T0, 10, 60_000) // jadi sending: masih terbuka
    expect(await s.enqueue(n(first!.dedupeKey))).toBe(false)
    await s.markSent(first!.id, T0)
    expect(await s.enqueue(n(first!.dedupeKey))).toBe(true) // yang lama selesai: pesan baru boleh
    const [other] = (await s.claimDue(T0, 10, 60_000)).filter((r) => r.dedupeKey !== first!.dedupeKey || r.id !== first!.id)
    await s.markFailed(other!.id, 'x')
    expect(await s.enqueue(n(other!.dedupeKey))).toBe(true) // failed juga bukan "terbuka"
  })

  it('claimDue: hanya yang jatuh tempo, urut, dibatasi, menyewa, dan menaikkan percobaan', async () => {
    const s = createDrizzleNotificationStore(db)
    const studio = await mkStudio('n2')
    const mk = (key: string, runAt: Date) => s.enqueue({ studioId: studio, kind: 'selection_submitted', dedupeKey: key, payload: { galleryId: 'g' }, runAt })
    await mk('c-late', at(10 * 60_000))
    await mk('c-b', at(2000))
    await mk('c-a', at(1000))
    await mk('c-c', at(3000))
    const mine = (rows: Array<{ dedupeKey: string }>) => rows.map((r) => r.dedupeKey).filter((k) => k.startsWith('c-'))

    const first = await s.claimDue(at(5000), 2, 60_000)
    expect(mine(first)).toEqual(['c-a', 'c-b']) // urut waktu, dibatasi limit
    expect(first.every((r) => r.status === 'sending' && r.attempts === 1)).toBe(true)
    expect(first[0]!.nextAttemptAt.getTime()).toBe(at(5000 + 60_000).getTime()) // sewa
    expect(mine(await s.claimDue(at(5000), 10, 60_000))).toEqual(['c-c']) // sisanya; 'c-late' belum jatuh tempo, a dan b masih disewa
    expect(mine(await s.claimDue(at(5000), 10, 60_000))).toEqual([])

    const again = await s.claimDue(at(5000 + 61_000), 10, 60_000) // sewa habis: diambil lagi, percobaan naik
    expect(mine(again).sort()).toEqual(['c-a', 'c-b', 'c-c'])
    expect(again.filter((r) => r.dedupeKey.startsWith('c-')).every((r) => r.attempts === 2)).toBe(true)
  })

  it('markRetry mengembalikan ke pending dengan waktu baru; markSkipped dan markFailed menyimpan alasan', async () => {
    const s = createDrizzleNotificationStore(db)
    const studio = await mkStudio('n3')
    for (const k of ['m1', 'm2', 'm3']) await s.enqueue({ studioId: studio, kind: 'selection_submitted', dedupeKey: k, payload: { galleryId: 'g' }, runAt: T0 })
    const rows = (await s.claimDue(T0, 50, 60_000)).filter((r) => ['m1', 'm2', 'm3'].includes(r.dedupeKey))
    const by = Object.fromEntries(rows.map((r) => [r.dedupeKey, r.id]))
    await s.markRetry(by.m1!, at(30_000), 'sementara')
    await s.markSkipped(by.m2!, 'galeri sudah dihapus')
    await s.markFailed(by.m3!, 'ditolak')
    expect(await statusOf(by.m1!)).toMatchObject({ status: 'pending', last_error: 'sementara' })
    expect(await statusOf(by.m2!)).toMatchObject({ status: 'skipped', last_error: 'galeri sudah dihapus' })
    expect(await statusOf(by.m3!)).toMatchObject({ status: 'failed', last_error: 'ditolak' })
    expect((await s.claimDue(at(29_000), 50, 60_000)).some((r) => r.id === by.m1)).toBe(false)
    expect((await s.claimDue(at(30_000), 50, 60_000)).some((r) => r.id === by.m1)).toBe(true)
  })

  it('lastSentAt mengembalikan waktu kirim terbaru per dedupe_key', async () => {
    const s = createDrizzleNotificationStore(db)
    const studio = await mkStudio('n4')
    expect(await s.lastSentAt('l-1')).toBeNull()
    for (const [i, t] of [1000, 5000, 3000].entries()) {
      await s.enqueue({ studioId: studio, kind: 'selection_submitted', dedupeKey: 'l-1', payload: { galleryId: 'g' }, runAt: at(0) })
      const [r] = (await s.claimDue(at(0), 10, 60_000)).filter((x) => x.dedupeKey === 'l-1')
      await s.markSent(r!.id, at(t))
      void i
    }
    expect((await s.lastSentAt('l-1'))!.getTime()).toBe(at(5000).getTime())
    expect(await s.lastSentAt('l-lain')).toBeNull()
  })

  it('email notifikasi disimpan per studio; null mematikan; studio lain utuh', async () => {
    const s = createDrizzleNotificationStore(db)
    const a = await mkStudio('n5a')
    const b = await mkStudio('n5b')
    expect(await s.getNotifyEmail(a)).toBeNull()
    await s.setNotifyEmail(a, 'a@x.test')
    await s.setNotifyEmail(b, 'b@x.test')
    await s.setNotifyEmail(a, 'a2@x.test')
    expect(await s.getNotifyEmail(a)).toBe('a2@x.test')
    expect(await s.getNotifyEmail(b)).toBe('b@x.test')
    await s.setNotifyEmail(a, null)
    expect(await s.getNotifyEmail(a)).toBeNull()
    expect(await s.getNotifyEmail(b)).toBe('b@x.test')
    expect(await s.getNotifyEmail('99999999-9999-4999-8999-999999999999')).toBeNull()
  })

  it('alur penuh dengan store asli: klien kirim pilihan, antrean, tick, email terkirim, dan jeda untuk perubahan berikutnya', async () => {
    const notifs = createDrizzleNotificationStore(db)
    const galleries = createDrizzleGalleryStore(db)
    const studio = await mkStudio('n6')
    await notifs.setNotifyEmail(studio, 'foto@x.test')
    const g = await galleries.insertGallery(studio, { title: 'Wedding "Uji"', maxSelect: 5, clientToken: 'q'.repeat(32) }, ['a', 'b', 'c'])
    await galleries.updateGallery(g.id, { status: 'ready' })
    for (const p of await galleries.photosWithStatus(g.id, 'processing')) await galleries.updatePhoto(p.id, { status: 'ready' })
    await galleries.replaceSelection(g.id, [0, 2], at(0))
    await galleries.submitSelection(g.id, at(0))

    const sent: Array<{ to: string; subject: string; text: string }> = []
    let clock = at(0)
    const notifier = createNotifier({ store: notifs, sender: { send: async (e) => void sent.push(e) }, galleries, appUrl: 'https://app.test', now: () => clock, log: () => {} })
    await notifier.selectionSubmitted({ studioId: studio, galleryId: g.id })
    await notifier.selectionSubmitted({ studioId: studio, galleryId: g.id }) // digabung
    expect((await pg.query('select count(*)::int as n from notifications where dedupe_key = $1', [`selection:${g.id}`])).rows[0]).toEqual({ n: 1 })

    expect(await notifier.tick()).toBe(0)
    clock = at(2 * 60_000)
    expect(await notifier.tick()).toBe(1)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ to: 'foto@x.test', subject: 'Klien memilih 2 foto: Wedding "Uji"' })
    expect(sent[0]!.text).toContain(`https://app.test/galleries/${g.id}`)
    expect(sent[0]!.text).toContain('2 foto dipilih dari batas 5')

    await galleries.replaceSelection(g.id, [0, 1, 2], clock)
    await galleries.submitSelection(g.id, clock)
    await notifier.selectionSubmitted({ studioId: studio, galleryId: g.id })
    const next = (await pg.query<{ next_attempt_at: Date }>(`select next_attempt_at from notifications where dedupe_key = $1 and status = 'pending'`, [`selection:${g.id}`])).rows[0]!
    expect(new Date(next.next_attempt_at).getTime()).toBe(clock.getTime() + 15 * 60_000) // jeda sejak email terakhir

    // galeri dihapus sebelum terkirim: dilewati
    await galleries.deleteGallery(studio, g.id)
    clock = at(2 * 60_000 + 15 * 60_000)
    expect(await notifier.tick()).toBe(1)
    expect(sent).toHaveLength(1)
    expect((await pg.query<{ status: string }>(`select status from notifications where dedupe_key = $1 order by created_at desc limit 1`, [`selection:${g.id}`])).rows[0]!.status).toBe('skipped')
  })
})

describe('Hapus galeri (SQL asli)', () => {
  const count = async (table: 'galleries' | 'photos' | 'selections') =>
    Number((await pg.query<{ n: string }>(`select count(*)::text as n from ${table}`)).rows[0]!.n)

  it('menghapus galeri beserta foto dan pilihannya (cascade), hanya milik studio yang meminta', async () => {
    const s = createDrizzleGalleryStore(db)
    const g = await s.insertGallery(studioA, { title: 'Hapus', maxSelect: null, clientToken: 'd'.repeat(32) }, ['a', 'b'])
    await s.updateGallery(g.id, { status: 'ready' })
    for (const p of await s.photosWithStatus(g.id, 'processing')) await s.updatePhoto(p.id, { status: 'ready' })
    await s.replaceSelection(g.id, [0, 1], new Date())
    const other = await s.insertGallery(studioA, { title: 'Aman', maxSelect: null, clientToken: 'e'.repeat(32) }, ['z'])
    await s.updateGallery(other.id, { status: 'ready' })

    const before = { g: await count('galleries'), p: await count('photos'), s: await count('selections') }

    // studio lain: tidak terhapus
    expect(await s.deleteGallery(studioB, g.id)).toBe(false)
    expect(await count('galleries')).toBe(before.g)

    expect(await s.deleteGallery(studioA, g.id)).toBe(true)
    expect(await count('galleries')).toBe(before.g - 1)
    expect(await count('photos')).toBe(before.p - 2)
    expect(await count('selections')).toBe(before.s - 2)
    expect(await s.getByClientToken('d'.repeat(32))).toBeNull()
    expect(await s.getByClientToken('e'.repeat(32))).not.toBeNull() // galeri lain utuh
    expect(await s.deleteGallery(studioA, g.id)).toBe(false) // sudah hilang
  })
})

describe('alur penuh lewat HTTP dengan SQL asli', () => {
  it('login, buat galeri, proses, lihat detail; studio lain tidak melihatnya', async () => {
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
    const TOKEN = 'ya29.token-uji-google-yang-cukup-panjang'
    const fetchFn = (async (input: string | URL | Request) => {
      const u = new URL(String(input))
      if (u.hostname === 'www.googleapis.com') return Response.json({ id: 'f', name: 'IMG_9.jpg', mimeType: 'image/jpeg', thumbnailLink: 'https://lh3.googleusercontent.com/abc=s220' })
      return new Response(PNG, { headers: { 'content-type': 'image/png' } })
    }) as typeof fetch
    const storage = memoryStorage()
    const store = createDrizzleGalleryStore(db)
    const processor = createGalleryProcessor({ store, storage, drive: createDriveClient({ fetchFn }), log: () => undefined })
    const origins = ['http://localhost:5391']
    const app = createApp({
      pingDb: async () => true,
      webOrigins: origins,
      galleries: { store, processor, storage, log: () => {}, limiter: createRateLimiter(), folderSource: null },
      notifications: { store: createDrizzleNotificationStore(db), emailAvailable: false },
      client: { store, storage, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
      auth: { store: createDrizzleAuthStore(db), google: null, jwtKey: secretKey('rahasia-uji-yang-panjang-sekali-0123456789'), cookieSecure: false, webOrigins: origins, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
    })
    const loginAs = async (email: string) => {
      const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
      expect(res.status).toBe(200)
      return authSession.parse(await res.json()).accessToken
    }
    const [A, B] = [await loginAs('a@studio.test'), await loginAs('b@studio.test')]
    const call = (t: string, method: string, p: string, body?: unknown) =>
      app.request(p, { method, headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })

    const created = galleryCreated.parse(await (await call(A, 'POST', '/api/galleries', { title: 'Lewat HTTP', driveFileIds: ['f', 'g'], driveAccessToken: TOKEN })).json())
    await processor.idle()
    const detail = (await (await call(A, 'GET', `/api/galleries/${created.id}`)).json()) as { status: string; progress: { ready: number } }
    expect(detail.status).toBe('ready')
    expect(detail.progress.ready).toBe(2)
    expect((await call(B, 'GET', `/api/galleries/${created.id}`)).status).toBe(404)
    expect(((await (await call(B, 'GET', '/api/galleries')).json()) as Array<{ title: string }>).some((g) => g.title === 'Lewat HTTP')).toBe(false)
  })
})

describe('Pendaftaran dengan kode undangan (SQL asli)', () => {
  const NOW = new Date('2026-12-22T00:00:00Z')
  const hashOf = (code: string) => hashInviteCode(normalizeInviteCode(code))
  const addInvite = async (o: { maxUses?: number; expiresAt?: Date | null; revokedAt?: Date | null } = {}) => {
    const code = generateInviteCode()
    await db.insert(schema.inviteCodes).values({ codeHash: hashOf(code), maxUses: o.maxUses ?? 1, expiresAt: o.expiresAt ?? null, revokedAt: o.revokedAt ?? null })
    return code
  }
  const reg = (codeHash: string, email: string, studioName = 'Studio Baru') => {
    let n = 0
    return createDrizzleAuthStore(db).registerWithInvite({ codeHash, email, name: 'Baru', studioName, passwordHash: 'hash-uji', newSlug: () => `studio-baru-${email.split('@')[0]}-${n++}`, now: NOW })
  }
  const usedOf = async (code: string) => (await db.select().from(schema.inviteCodes).where(eq(schema.inviteCodes.codeHash, hashOf(code))))[0]!.usedCount

  it('berhasil: jatah naik 1, studio dan pengguna baru terbentuk, pengguna menunjuk kode itu', async () => {
    const code = await addInvite()
    const r = await reg(hashOf(code), 'n1@studio.test')
    expect(r.ok).toBe(true)
    expect(await usedOf(code)).toBe(1)
    const u = (await db.select().from(schema.users).where(eq(schema.users.email, 'n1@studio.test')))[0]!
    const inv = (await db.select().from(schema.inviteCodes).where(eq(schema.inviteCodes.codeHash, hashOf(code))))[0]!
    expect(u.inviteId).toBe(inv.id)
    expect((await createDrizzleAuthStore(db).userByEmail('n1@studio.test'))?.studioName).toBe('Studio Baru')
  })

  it('dua pendaftar bersamaan dengan kode sekali pakai: tepat satu menang, yang kalah tidak meninggalkan studio atau pengguna', async () => {
    const code = await addInvite()
    const studiosBefore = (await db.select().from(schema.studios)).length
    const [a, b] = await Promise.all([reg(hashOf(code), 'r1@studio.test', 'Balapan 1'), reg(hashOf(code), 'r2@studio.test', 'Balapan 2')])
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1)
    const loser = [a, b].find((x) => !x.ok)!
    expect(loser).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await usedOf(code)).toBe(1)
    expect((await db.select().from(schema.studios)).length).toBe(studiosBefore + 1)
    const emails = (await db.select().from(schema.users)).map((u) => u.email)
    expect(emails.filter((e) => e === 'r1@studio.test' || e === 'r2@studio.test')).toHaveLength(1)
  })

  it('jatah 3: tiga berhasil berurutan, keempat ditolak dan used_count tidak melewati max_uses', async () => {
    const code = await addInvite({ maxUses: 3 })
    for (const i of [1, 2, 3]) expect((await reg(hashOf(code), `m${i}@studio.test`)).ok).toBe(true)
    expect(await reg(hashOf(code), 'm4@studio.test')).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await usedOf(code)).toBe(3)
  })

  it('email sudah ada: semuanya dibatalkan (jatah kode tidak berkurang, studio tidak tertinggal)', async () => {
    const code = await addInvite()
    const studiosBefore = (await db.select().from(schema.studios)).length
    expect(await reg(hashOf(code), 'a@studio.test', 'Studio Duplikat')).toEqual({ ok: false, reason: 'email_taken' })
    expect(await usedOf(code)).toBe(0)
    expect((await db.select().from(schema.studios)).length).toBe(studiosBefore)
    // kode yang sama masih berguna untuk email lain
    expect((await reg(hashOf(code), 'setelah-gagal@studio.test')).ok).toBe(true)
  })

  it('kode dicabut, kedaluwarsa, atau tidak ada: ditolak, tidak ada yang dibuat', async () => {
    const usersBefore = (await db.select().from(schema.users)).length
    const revoked = await addInvite({ revokedAt: new Date('2026-12-01T00:00:00Z') })
    const expired = await addInvite({ expiresAt: new Date('2026-12-21T00:00:00Z') })
    for (const [i, c] of [revoked, expired, generateInviteCode()].entries()) {
      expect(await reg(hashOf(c), `x${i}@studio.test`)).toEqual({ ok: false, reason: 'invalid_code' })
    }
    expect((await db.select().from(schema.users)).length).toBe(usersBefore)
  })

  it('inviteUsable cocok dengan aturan yang sama (aktif, dicabut, kedaluwarsa, habis, tidak ada)', async () => {
    const s = createDrizzleAuthStore(db)
    const ok = await addInvite()
    const revoked = await addInvite({ revokedAt: NOW })
    const expired = await addInvite({ expiresAt: NOW }) // kedaluwarsa tepat saat ini = sudah tidak berlaku
    const used = await addInvite()
    await reg(hashOf(used), 'habis@studio.test')
    expect(await s.inviteUsable(hashOf(ok), NOW)).toBe(true)
    for (const c of [revoked, expired, used, generateInviteCode()]) expect(await s.inviteUsable(hashOf(c), NOW)).toBe(false)
  })

  it('basis data menolak used_count melebihi max_uses (CHECK) dan hash kode ganda (indeks unik)', async () => {
    const code = await addInvite()
    await expect(db.update(schema.inviteCodes).set({ usedCount: 2 }).where(eq(schema.inviteCodes.codeHash, hashOf(code)))).rejects.toThrow()
    await expect(db.insert(schema.inviteCodes).values({ codeHash: hashOf(code) })).rejects.toThrow()
  })

  it('alur HTTP penuh dengan Drizzle: daftar, masuk, dan studio baru terpisah dari studio lain', async () => {
    const code = await addInvite()
    const origins = ['http://localhost:5391']
    const store = createDrizzleGalleryStore(db)
    const storage = memoryStorage()
    const processor = createGalleryProcessor({ store, storage, drive: createDriveClient({ fetchFn: async () => new Response('x', { status: 500 }), retryDelayMs: 0 }), log: () => undefined })
    const app = createApp({
      pingDb: async () => true,
      webOrigins: origins,
      galleries: { store, processor, storage, log: () => {}, limiter: createRateLimiter(), folderSource: null },
      notifications: { store: createDrizzleNotificationStore(db), emailAvailable: false },
      client: { store, storage, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
      auth: { store: createDrizzleAuthStore(db), google: null, jwtKey: secretKey('rahasia-uji-yang-panjang-sekali-0123456789'), cookieSecure: false, webOrigins: origins, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
    })
    const post = (p: string, b: unknown) => app.request(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
    const res = await post('/api/auth/register', { code, name: 'Lewat HTTP', studioName: 'Studio HTTP', email: 'http@studio.test', password: 'kata-sandi-baru-12345' })
    expect(res.status).toBe(201)
    const session = authSession.parse(await res.json())
    expect(session.user.studioId).not.toBe(studioA)
    expect(session.user.studioId).not.toBe(studioB)
    expect((await post('/api/auth/login', { email: 'http@studio.test', password: 'kata-sandi-baru-12345' })).status).toBe(200)
    // pemakaian kedua kode yang sama ditolak
    expect((await post('/api/auth/register', { code, name: 'X', studioName: 'Y', email: 'dua@studio.test', password: 'kata-sandi-baru-12345' })).status).toBe(403)
    const slug = (await db.select().from(schema.studios).where(eq(schema.studios.id, session.user.studioId)))[0]!.slug
    expect(slug).toMatch(/^studio-http-[a-z0-9]{6}$/)
  })
})

describe('Kuota studio (SQL asli)', () => {
  const input = (n: string) => ({ title: `Galeri ${n}`, maxSelect: null, clientToken: `quota-${n}-`.padEnd(32, 'q') })
  const ids = (n: number, tag = 'd') => Array.from({ length: n }, (_, i) => `${tag}${i}`)
  const newStudio = async (slug: string, plan: 'free' | 'pro' | 'unlimited' = 'free') =>
    (await db.insert(schema.studios).values({ slug, name: `Studio ${slug}`, plan }).returning())[0]!.id

  it('kolom plan bawaan free, dan basis data menolak nilai paket yang tidak dikenal', async () => {
    const [row] = await db.insert(schema.studios).values({ slug: 'q-default', name: 'Q' }).returning()
    expect(row!.plan).toBe('free')
    await expect(db.execute(sql`update studios set plan = 'gold' where slug = 'q-default'`)).rejects.toThrow()
  })

  it('usageForStudio: paket, jumlah galeri, dan semua foto (semua status), hanya milik studio itu', async () => {
    const s = createDrizzleGalleryStore(db)
    const a = await newStudio('q-usage-a', 'pro')
    const b = await newStudio('q-usage-b')
    const g = await s.insertGallery(a, input('u1'), ids(4))
    await s.insertGallery(a, input('u2'), ids(3))
    await s.insertGallery(b, input('u3'), ids(9))
    const first = (await s.photosWithStatus(g.id, 'processing'))[0]!
    await s.updatePhoto(first.id, { status: 'failed', error: 'gagal' })
    expect(await s.usageForStudio(a)).toEqual({ plan: 'pro', galleries: 2, photos: 7 })
    expect(await s.usageForStudio(b)).toEqual({ plan: 'free', galleries: 1, photos: 9 })
    expect(await s.usageForStudio('99999999-9999-4999-8999-999999999999')).toEqual({ plan: 'free', galleries: 0, photos: 0 })
  })

  it('batas galeri: tiga boleh, keempat ditolak, dan penolakan tidak menyisakan galeri atau foto', async () => {
    const s = createDrizzleGalleryStore(db)
    const st = await newStudio('q-galleries')
    for (const n of ['1', '2', '3']) expect((await s.createWithinQuota(st, input(`g${n}`), ids(2))).ok).toBe(true)
    const photosBefore = (await db.select().from(schema.photos)).length
    const denied = await s.createWithinQuota(st, input('g4'), ids(2))
    expect(denied).toMatchObject({ ok: false, plan: 'free', denial: { reason: 'galleries', limit: 3, used: 3 } })
    expect((await s.usageForStudio(st)).galleries).toBe(3)
    expect((await db.select().from(schema.photos)).length).toBe(photosBefore)
  })

  it('batas foto 300: tepat di batas boleh, satu lebih ditolak', async () => {
    const s = createDrizzleGalleryStore(db)
    const st = await newStudio('q-photos')
    expect((await s.createWithinQuota(st, input('p1'), ids(250))).ok).toBe(true)
    expect(await s.createWithinQuota(st, input('p2'), ids(51, 'e'))).toMatchObject({ ok: false, denial: { reason: 'photos', limit: 300, used: 250 } })
    expect((await s.createWithinQuota(st, input('p3'), ids(50, 'f'))).ok).toBe(true)
    expect((await s.usageForStudio(st)).photos).toBe(300)
  })

  it('dua pembuatan bersamaan dengan satu slot tersisa: tepat satu berhasil dan tidak ada galeri berlebih', async () => {
    const s = createDrizzleGalleryStore(db)
    const st = await newStudio('q-race')
    await s.createWithinQuota(st, input('r1'), ids(1))
    await s.createWithinQuota(st, input('r2'), ids(1))
    const rs = await Promise.all([s.createWithinQuota(st, input('r3'), ids(1, 'x')), s.createWithinQuota(st, input('r4'), ids(1, 'y'))])
    expect(rs.filter((r) => r.ok)).toHaveLength(1)
    expect((await s.usageForStudio(st)).galleries).toBe(3)
  })

  it('createWithinQuota mengunci baris studio (FOR UPDATE) sebelum menghitung', async () => {
    // PGlite hanya punya satu koneksi, jadi balapan nyata tidak bisa dipancing di sini. Yang bisa dibuktikan: kunci ada di SQL-nya.
    const queries: string[] = []
    const spy = drizzle(pg, { schema, logger: { logQuery: (q: string) => void queries.push(q) } }) as unknown as Db
    const st = await newStudio('q-lock')
    await createDrizzleGalleryStore(spy).createWithinQuota(st, input('l1'), ids(1))
    const lockIdx = queries.findIndex((q) => /from "studios"/i.test(q) && /for update/i.test(q))
    const countIdx = queries.findIndex((q) => /count\(\*\)/i.test(q))
    expect(lockIdx).toBeGreaterThanOrEqual(0)
    expect(countIdx).toBeGreaterThan(lockIdx) // kunci diambil lebih dulu daripada menghitung
  })

  it('paket Tanpa batas melewati batas Gratis, dan studio lain tidak ikut terhitung', async () => {
    const s = createDrizzleGalleryStore(db)
    const big = await newStudio('q-unlimited', 'unlimited')
    const small = await newStudio('q-small')
    for (let i = 0; i < 5; i++) expect((await s.createWithinQuota(big, input(`b${i}`), ids(100, `b${i}-`))).ok).toBe(true)
    expect((await s.createWithinQuota(small, input('s1'), ids(5))).ok).toBe(true)
  })

  it('menghapus galeri membebaskan kuota; mengganti paket langsung berlaku', async () => {
    const s = createDrizzleGalleryStore(db)
    const st = await newStudio('q-free-slot')
    const made: string[] = []
    for (const n of ['1', '2', '3']) {
      const r = await s.createWithinQuota(st, input(`f${n}`), ids(1))
      if (r.ok) made.push(r.gallery.id)
    }
    expect((await s.createWithinQuota(st, input('f4'), ids(1))).ok).toBe(false)
    expect(await s.deleteGallery(st, made[0]!)).toBe(true)
    expect((await s.createWithinQuota(st, input('f5'), ids(1))).ok).toBe(true)
    expect((await s.createWithinQuota(st, input('f6'), ids(1))).ok).toBe(false)
    await db.update(schema.studios).set({ plan: 'pro' }).where(eq(schema.studios.id, st))
    expect((await s.createWithinQuota(st, input('f7'), ids(1))).ok).toBe(true)
  })

  it('alur HTTP: /usage dan 403 di batas, dengan SQL asli', async () => {
    const st = await newStudio('q-http')
    await db.insert(schema.users).values({ studioId: st, email: 'q-http@studio.test', name: 'Q', passwordHash: await hashPassword(PASSWORD) })
    const origins = ['http://localhost:5391']
    const store = createDrizzleGalleryStore(db)
    const storage = memoryStorage()
    const processor = createGalleryProcessor({ store, storage, drive: createDriveClient({ fetchFn: async () => new Response('x', { status: 500 }), retryDelayMs: 0 }), log: () => undefined })
    const app = createApp({
      pingDb: async () => true,
      webOrigins: origins,
      galleries: { store, processor, storage, log: () => {}, limiter: createRateLimiter(), folderSource: null },
      notifications: { store: createDrizzleNotificationStore(db), emailAvailable: false },
      client: { store, storage, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
      auth: { store: createDrizzleAuthStore(db), google: null, jwtKey: secretKey('rahasia-uji-yang-panjang-sekali-0123456789'), cookieSecure: false, webOrigins: origins, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
    })
    const login = await app.request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'q-http@studio.test', password: PASSWORD }) })
    const token = authSession.parse(await login.json()).accessToken
    const call = (method: string, p: string, body?: unknown) =>
      app.request(p, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })

    expect(await (await call('GET', '/api/galleries/usage')).json()).toMatchObject({ plan: 'free', used: { galleries: 0, photos: 0 }, limits: { maxGalleries: 3, maxPhotos: 300 } })
    for (let i = 0; i < 3; i++) {
      expect((await call('POST', '/api/galleries', { title: `G${i}`, driveFileIds: ['f', 'g'], driveAccessToken: 'x'.repeat(20) })).status).toBe(201)
      await processor.idle()
    }
    const denied = await call('POST', '/api/galleries', { title: 'Keempat', driveFileIds: ['f'], driveAccessToken: 'x'.repeat(20) })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ code: 'quota_galleries', limit: 3, used: 3 })
    expect(await (await call('GET', '/api/galleries/usage')).json()).toMatchObject({ used: { galleries: 3, photos: 6 } })
  })
})

describe('Daftar terbuka lewat Google (SQL asli)', () => {
  const NOW = new Date('2026-12-22T00:00:00Z')
  const reg = (sub: string, email: string, name: string | null = 'Rani') => {
    let n = 0
    return createDrizzleAuthStore(db).registerWithGoogle({ sub, email, name, studioName: `Studio ${name ?? 'Baru'}`, newSlug: () => `g-${sub}-${n++}`, now: NOW })
  }
  const count = async (t: typeof schema.users | typeof schema.studios) => (await db.select().from(t)).length

  it('membuat studio Gratis dan pengguna tanpa kata sandi, terkunci ke Google, dengan waktu persetujuan', async () => {
    const r = await reg('g-sub-1', 'g1@gmail.test')
    expect(r.ok).toBe(true)
    const u = (await db.select().from(schema.users).where(eq(schema.users.email, 'g1@gmail.test')))[0]!
    expect(u).toMatchObject({ passwordHash: null, googleSub: 'g-sub-1', name: 'Rani', inviteId: null })
    expect(u.termsAcceptedAt?.toISOString()).toBe(NOW.toISOString())
    const st = (await db.select().from(schema.studios).where(eq(schema.studios.id, u.studioId)))[0]!
    expect(st).toMatchObject({ plan: 'free', name: 'Studio Rani' })
    expect(await createDrizzleAuthStore(db).userByGoogleSub('g-sub-1')).toMatchObject({ email: 'g1@gmail.test', studioName: 'Studio Rani' })
  })

  it('email sudah ada: dibatalkan seluruhnya (tidak ada studio atau pengguna tertinggal)', async () => {
    const [studios0, users0] = [await count(schema.studios), await count(schema.users)]
    expect(await reg('g-sub-2', 'a@studio.test')).toEqual({ ok: false, reason: 'taken' })
    expect([await count(schema.studios), await count(schema.users)]).toEqual([studios0, users0])
  })

  it('identitas Google sudah dipakai akun lain (email beda): dibatalkan seluruhnya', async () => {
    await reg('g-sub-3', 'g3@gmail.test')
    const [studios0, users0] = [await count(schema.studios), await count(schema.users)]
    expect(await reg('g-sub-3', 'g3-lain@gmail.test')).toEqual({ ok: false, reason: 'taken' })
    expect([await count(schema.studios), await count(schema.users)]).toEqual([studios0, users0])
  })

  it('dua pendaftaran bersamaan untuk identitas yang sama: tepat satu akun dan satu studio baru', async () => {
    const [studios0, users0] = [await count(schema.studios), await count(schema.users)]
    const rs = await Promise.all([reg('g-sub-4', 'g4@gmail.test'), reg('g-sub-4', 'g4@gmail.test')])
    expect(rs.filter((r) => r.ok)).toHaveLength(1)
    expect([await count(schema.studios), await count(schema.users)]).toEqual([studios0 + 1, users0 + 1])
  })

  it('alur HTTP penuh: daftar (201), masuk lagi (200), paket Gratis, dan studio terpisah', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256')
    const CLIENT = 'klien-uji.apps.googleusercontent.com'
    const nonce = 'nonce-uji-yang-cukup-panjang-123'
    const cred = await new SignJWT({ nonce, email_verified: true, sub: 'g-sub-http', email: 'http-g@gmail.test', name: 'Dewi Lestari' })
      .setProtectedHeader({ alg: 'RS256' }).setIssuer('https://accounts.google.com').setAudience(CLIENT).setIssuedAt().setExpirationTime('10m').sign(privateKey)
    const origins = ['http://localhost:5391']
    const store = createDrizzleGalleryStore(db)
    const storage = memoryStorage()
    const processor = createGalleryProcessor({ store, storage, drive: createDriveClient({ fetchFn: async () => new Response('x', { status: 500 }), retryDelayMs: 0 }), log: () => undefined })
    const app = createApp({
      pingDb: async () => true,
      webOrigins: origins,
      galleries: { store, processor, storage, log: () => {}, limiter: createRateLimiter(), folderSource: null },
      notifications: { store: createDrizzleNotificationStore(db), emailAvailable: false },
      client: { store, storage, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
      auth: { store: createDrizzleAuthStore(db), google: createGoogleVerifier(CLIENT, publicKey), openSignup: true, jwtKey: secretKey('rahasia-uji-yang-panjang-sekali-0123456789'), cookieSecure: false, webOrigins: origins, limiter: createRateLimiter(), clientIp: () => '203.0.113.9' },
    })
    const post = (p: string, b: unknown) => app.request(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
    const first = await post('/api/auth/google/signup', { credential: cred, nonce, acceptTerms: true })
    expect(first.status).toBe(201)
    const session = authSession.parse(await first.json())
    expect(session.user).toMatchObject({ email: 'http-g@gmail.test', studioName: 'Studio Dewi', hasPassword: false })
    expect(session.user.studioId).not.toBe(studioA)
    expect((await post('/api/auth/google/signup', { credential: cred, nonce, acceptTerms: true })).status).toBe(200)
    const usage = await app.request('/api/galleries/usage', { headers: { Authorization: `Bearer ${session.accessToken}` } })
    expect(await usage.json()).toMatchObject({ plan: 'free', used: { galleries: 0, photos: 0 } })
    expect((await post('/api/auth/google/signup', { credential: cred, nonce, acceptTerms: false })).status).toBe(400)
  })
})
