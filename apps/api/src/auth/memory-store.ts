import { randomUUID } from 'node:crypto'
import type { AuthStore, NewRefresh, RefreshRecord, RegisterGoogleResult, UserRecord } from './store.js'

/** Implementasi di memori, hanya untuk tes. */
export function createMemoryAuthStore(seed: UserRecord[] = []) {
  const userList = new Map(seed.map((u) => [u.id, { ...u }]))
  const refresh = new Map<string, RefreshRecord & { tokenHash: string }>()
  /** userId -> waktu persetujuan ketentuan (untuk tes). */
  const termsAccepted = new Map<string, Date>()

  const store: AuthStore = {
    async userByEmail(email) {
      return [...userList.values()].find((u) => u.email === email) ?? null
    },
    async userById(id) {
      return userList.get(id) ?? null
    },
    async userByGoogleSub(sub) {
      return [...userList.values()].find((u) => u.googleSub === sub) ?? null
    },
    async linkGoogleSub(userId, sub) {
      const u = userList.get(userId)
      if (!u || u.googleSub) return false
      u.googleSub = sub
      return true
    },
    async createRefresh(r: NewRefresh) {
      const id = randomUUID()
      refresh.set(id, { id, ...r, revokedAt: null })
    },
    async refreshByHash(tokenHash) {
      return [...refresh.values()].find((r) => r.tokenHash === tokenHash) ?? null
    },
    async rotateRefresh(oldId, next, now) {
      const old = refresh.get(oldId)
      if (!old || old.revokedAt) return false
      old.revokedAt = now
      await store.createRefresh(next)
      return true
    },
    async revokeFamily(familyId, now) {
      for (const r of refresh.values()) if (r.familyId === familyId && !r.revokedAt) r.revokedAt = now
    },
    async updateProfile(userId, profile) {
      const u = userList.get(userId)
      if (!u) return false
      u.name = profile.name
      // Semua pengguna satu studio memakai nama studio yang sama.
      for (const other of userList.values()) if (other.studioId === u.studioId) other.studioName = profile.studioName
      return true
    },
    async changePassword(userId, passwordHash, now) {
      const u = userList.get(userId)
      if (!u) return false
      u.passwordHash = passwordHash
      for (const r of refresh.values()) if (r.userId === userId && !r.revokedAt) r.revokedAt = now
      return true
    },
    async registerWithPassword(i): Promise<RegisterGoogleResult> {
      if ([...userList.values()].some((u) => u.email === i.email)) return { ok: false, reason: 'taken' }
      const user: UserRecord = { id: randomUUID(), email: i.email, name: i.name, passwordHash: i.passwordHash, googleSub: null, studioId: randomUUID(), studioName: i.studioName }
      userList.set(user.id, user)
      termsAccepted.set(user.id, i.now)
      return { ok: true, user }
    },
    async registerWithGoogle(i): Promise<RegisterGoogleResult> {
      if ([...userList.values()].some((u) => u.email === i.email || u.googleSub === i.sub)) return { ok: false, reason: 'taken' }
      const user: UserRecord = { id: randomUUID(), email: i.email, name: i.name, passwordHash: null, googleSub: i.sub, studioId: randomUUID(), studioName: i.studioName }
      userList.set(user.id, user)
      termsAccepted.set(user.id, i.now)
      return { ok: true, user }
    },
  }
  return {
    store,
    users: userList,
    tokens: refresh,
    termsAccepted,
    /** Untuk tes: hapus pengguna seolah akun dihapus admin. */
    deleteUser: (id: string) => userList.delete(id),
  }
}
