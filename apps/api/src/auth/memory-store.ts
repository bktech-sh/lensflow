import { randomUUID } from 'node:crypto'
import { generateInviteCode, hashInviteCode, normalizeInviteCode } from './invites.js'
import type { AuthStore, NewRefresh, RefreshRecord, RegisterGoogleResult, RegisterResult, UserRecord } from './store.js'

interface MemInvite {
  id: string
  maxUses: number
  usedCount: number
  expiresAt: Date | null
  revokedAt: Date | null
}

/** Implementasi di memori, hanya untuk tes. */
export function createMemoryAuthStore(seed: UserRecord[] = []) {
  const userList = new Map(seed.map((u) => [u.id, { ...u }]))
  const refresh = new Map<string, RefreshRecord & { tokenHash: string }>()
  const invites = new Map<string, MemInvite>()
  /** userId -> waktu persetujuan ketentuan (untuk tes). */
  const termsAccepted = new Map<string, Date>()
  const usable = (r: MemInvite | undefined, now: Date) => !!r && !r.revokedAt && (!r.expiresAt || r.expiresAt > now) && r.usedCount < r.maxUses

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
    async registerWithGoogle(i): Promise<RegisterGoogleResult> {
      if ([...userList.values()].some((u) => u.email === i.email || u.googleSub === i.sub)) return { ok: false, reason: 'taken' }
      const user: UserRecord = { id: randomUUID(), email: i.email, name: i.name, passwordHash: null, googleSub: i.sub, studioId: randomUUID(), studioName: i.studioName }
      userList.set(user.id, user)
      termsAccepted.set(user.id, i.now)
      return { ok: true, user }
    },
    async inviteUsable(codeHash, now) {
      return usable(invites.get(codeHash), now)
    },
    async registerWithInvite(i): Promise<RegisterResult> {
      // Tanpa await di antara pemeriksaan dan pemakaian jatah: setara dengan UPDATE bersyarat atomik di database.
      const inv = invites.get(i.codeHash)
      if (!inv || !usable(inv, i.now)) return { ok: false, reason: 'invalid_code' }
      if ([...userList.values()].some((u) => u.email === i.email)) return { ok: false, reason: 'email_taken' }
      inv.usedCount += 1
      const user: UserRecord = {
        id: randomUUID(),
        email: i.email,
        name: i.name,
        passwordHash: i.passwordHash,
        googleSub: null,
        studioId: randomUUID(),
        studioName: i.studioName,
      }
      userList.set(user.id, user)
      return { ok: true, user }
    },
  }
  return {
    store,
    users: userList,
    tokens: refresh,
    invites,
    termsAccepted,
    /** Untuk tes: buat kode undangan, mengembalikan kode asli (yang disimpan hanya hash-nya). */
    addInvite(opts: { maxUses?: number; expiresAt?: Date | null; revokedAt?: Date | null } = {}) {
      const code = generateInviteCode()
      invites.set(hashInviteCode(normalizeInviteCode(code)), {
        id: randomUUID(),
        maxUses: opts.maxUses ?? 1,
        usedCount: 0,
        expiresAt: opts.expiresAt ?? null,
        revokedAt: opts.revokedAt ?? null,
      })
      return code
    },
    /** Untuk tes: hapus pengguna seolah akun dihapus admin. */
    deleteUser: (id: string) => userList.delete(id),
  }
}
