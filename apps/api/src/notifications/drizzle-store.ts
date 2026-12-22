import { and, asc, desc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { notifications, studios } from '../db/schema.js'
import type { NotificationKind, NotificationRow, NotificationStatus, NotificationStore } from './store.js'

const toRow = (r: typeof notifications.$inferSelect): NotificationRow => ({
  id: r.id,
  studioId: r.studioId,
  kind: r.kind as NotificationKind,
  dedupeKey: r.dedupeKey,
  payload: r.payload as { galleryId: string },
  status: r.status as NotificationStatus,
  attempts: r.attempts,
  nextAttemptAt: r.nextAttemptAt,
  sentAt: r.sentAt,
  lastError: r.lastError,
})

const OPEN = ['pending', 'sending']

export function createDrizzleNotificationStore(db: Db): NotificationStore {
  return {
    async enqueue(n) {
      const rows = await db
        .insert(notifications)
        .values({ studioId: n.studioId, kind: n.kind, dedupeKey: n.dedupeKey, payload: n.payload, nextAttemptAt: n.runAt })
        // Cocok dengan indeks unik parsial notifications_open_dedupe_uq: hanya satu pesan terbuka per dedupe_key.
        .onConflictDoNothing({ target: notifications.dedupeKey, where: sql`${notifications.status} in ('pending', 'sending')` })
        .returning({ id: notifications.id })
      return rows.length > 0
    },

    async lastSentAt(dedupeKey) {
      const rows = await db
        .select({ sentAt: notifications.sentAt })
        .from(notifications)
        .where(and(eq(notifications.dedupeKey, dedupeKey), isNotNull(notifications.sentAt)))
        .orderBy(desc(notifications.sentAt))
        .limit(1)
      return rows[0]?.sentAt ?? null
    },

    async claimDue(now, limit, leaseMs) {
      return db.transaction(async (tx) => {
        const due = await tx
          .select({ id: notifications.id })
          .from(notifications)
          .where(and(inArray(notifications.status, OPEN), lte(notifications.nextAttemptAt, now)))
          .orderBy(asc(notifications.nextAttemptAt))
          .limit(limit)
          .for('update', { skipLocked: true })
        if (due.length === 0) return []
        const claimed = await tx
          .update(notifications)
          .set({ status: 'sending', attempts: sql`${notifications.attempts} + 1`, nextAttemptAt: new Date(now.getTime() + leaseMs) })
          .where(inArray(notifications.id, due.map((d) => d.id)))
          .returning()
        // RETURNING tidak menjamin urutan: kembalikan sesuai urutan antrean (paling lama dulu).
        const order = new Map(due.map((d, i) => [d.id, i]))
        return claimed.sort((a, b) => order.get(a.id)! - order.get(b.id)!).map(toRow)
      })
    },

    async markSent(id, now) {
      await db.update(notifications).set({ status: 'sent', sentAt: now, lastError: null }).where(eq(notifications.id, id))
    },
    async markRetry(id, nextAttemptAt, error) {
      await db.update(notifications).set({ status: 'pending', nextAttemptAt, lastError: error }).where(eq(notifications.id, id))
    },
    async markFailed(id, error) {
      await db.update(notifications).set({ status: 'failed', lastError: error }).where(eq(notifications.id, id))
    },
    async markSkipped(id, reason) {
      await db.update(notifications).set({ status: 'skipped', lastError: reason }).where(eq(notifications.id, id))
    },

    async getNotifyEmail(studioId) {
      const rows = await db.select({ email: studios.notifyEmail }).from(studios).where(eq(studios.id, studioId)).limit(1)
      return rows[0]?.email ?? null
    },
    async setNotifyEmail(studioId, email) {
      await db.update(studios).set({ notifyEmail: email }).where(eq(studios.id, studioId))
    },
  }
}
