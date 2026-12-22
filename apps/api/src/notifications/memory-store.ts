import { randomUUID } from 'node:crypto'
import type { NewNotification, NotificationRow, NotificationStore } from './store.js'

/** Implementasi di memori untuk tes dan server demo. */
export function createMemoryNotificationStore() {
  const rows = new Map<string, NotificationRow>()
  const emails = new Map<string, string>()
  const open = (r: NotificationRow) => r.status === 'pending' || r.status === 'sending'

  const store: NotificationStore = {
    async enqueue(n: NewNotification) {
      if ([...rows.values()].some((r) => r.dedupeKey === n.dedupeKey && open(r))) return false
      const id = randomUUID()
      rows.set(id, { id, studioId: n.studioId, kind: n.kind, dedupeKey: n.dedupeKey, payload: n.payload, status: 'pending', attempts: 0, nextAttemptAt: n.runAt, sentAt: null, lastError: null })
      return true
    },
    async lastSentAt(dedupeKey) {
      const times = [...rows.values()].filter((r) => r.dedupeKey === dedupeKey && r.sentAt).map((r) => r.sentAt!.getTime())
      return times.length ? new Date(Math.max(...times)) : null
    },
    async claimDue(now, limit, leaseMs) {
      const due = [...rows.values()]
        .filter((r) => open(r) && r.nextAttemptAt.getTime() <= now.getTime())
        .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime())
        .slice(0, limit)
      for (const r of due) {
        r.status = 'sending'
        r.attempts += 1
        r.nextAttemptAt = new Date(now.getTime() + leaseMs)
      }
      return due.map((r) => ({ ...r }))
    },
    async markSent(id, now) {
      const r = rows.get(id)
      if (r) Object.assign(r, { status: 'sent', sentAt: now, lastError: null })
    },
    async markRetry(id, nextAttemptAt, error) {
      const r = rows.get(id)
      if (r) Object.assign(r, { status: 'pending', nextAttemptAt, lastError: error })
    },
    async markFailed(id, error) {
      const r = rows.get(id)
      if (r) Object.assign(r, { status: 'failed', lastError: error })
    },
    async markSkipped(id, reason) {
      const r = rows.get(id)
      if (r) Object.assign(r, { status: 'skipped', lastError: reason })
    },
    async getNotifyEmail(studioId) {
      return emails.get(studioId) ?? null
    },
    async setNotifyEmail(studioId, email) {
      if (email === null) emails.delete(studioId)
      else emails.set(studioId, email)
    },
  }
  return { store, rows, emails }
}
