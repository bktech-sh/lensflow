import { count, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { galleries, photos, studios, users } from '../db/schema.js'
import type { AdminRows, StorageSizes } from './summary.js'

export interface AdminSource {
  rows(): Promise<AdminRows>
  /** Null bila ukuran tidak bisa dibaca (storage bukan Supabase). */
  storageSizes(): Promise<StorageSizes | null>
}

/** Hanya SELECT. Kolom dipilih satu per satu supaya data klien, token, dan sandi tidak pernah ikut terbaca. */
export function createDrizzleAdminSource(db: Db, bucket: string | undefined): AdminSource {
  return {
    async rows() {
      const [s, u, g, p] = await Promise.all([
        db.select({ id: studios.id, name: studios.name, plan: studios.plan, createdAt: studios.createdAt }).from(studios),
        db.select({ studioId: users.studioId, email: users.email, createdAt: users.createdAt }).from(users),
        db.select({ id: galleries.id, studioId: galleries.studioId, status: galleries.status, createdAt: galleries.createdAt, submittedAt: galleries.submittedAt }).from(galleries),
        db.select({ galleryId: photos.galleryId, count: count() }).from(photos).groupBy(photos.galleryId),
      ])
      return { studios: s, users: u, galleries: g, photoCounts: p }
    },
    async storageSizes() {
      if (!bucket) return null
      try {
        const res = (await db.execute(
          sql`select split_part(name, '/', 1) || '/' || split_part(name, '/', 2) as folder, sum((metadata->>'size')::bigint)::text as bytes from storage.objects where bucket_id = ${bucket} group by 1`
        )) as unknown
        const list = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as { folder: string; bytes: string | null }[]
        return new Map(list.map((r) => [r.folder, Number(r.bytes ?? 0)]))
      } catch (e) {
        console.error('[admin] ukuran storage tidak terbaca:', (e as Error).message)
        return null
      }
    },
  }
}
