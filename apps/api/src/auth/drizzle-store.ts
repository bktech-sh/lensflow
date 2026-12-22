import { and, eq, isNull } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { refreshTokens, studios, users } from '../db/schema.js'
import type { AuthStore, NewRefresh, RefreshRecord, UserRecord } from './store.js'

const userColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  passwordHash: users.passwordHash,
  googleSub: users.googleSub,
  studioId: users.studioId,
  studioName: studios.name,
}

export function createDrizzleAuthStore(db: Db): AuthStore {
  const oneUser = async (where: ReturnType<typeof eq>): Promise<UserRecord | null> => {
    const rows = await db.select(userColumns).from(users).innerJoin(studios, eq(studios.id, users.studioId)).where(where).limit(1)
    return rows[0] ?? null
  }
  const toRecord = (r: typeof refreshTokens.$inferSelect): RefreshRecord => ({
    id: r.id,
    userId: r.userId,
    familyId: r.familyId,
    expiresAt: r.expiresAt,
    revokedAt: r.revokedAt,
  })

  return {
    userByEmail: (email) => oneUser(eq(users.email, email)),
    userById: (id) => oneUser(eq(users.id, id)),
    userByGoogleSub: (sub) => oneUser(eq(users.googleSub, sub)),

    async linkGoogleSub(userId, sub) {
      const rows = await db
        .update(users)
        .set({ googleSub: sub })
        .where(and(eq(users.id, userId), isNull(users.googleSub)))
        .returning({ id: users.id })
      return rows.length === 1
    },

    async createRefresh(r: NewRefresh) {
      await db.insert(refreshTokens).values(r)
    },

    async refreshByHash(tokenHash) {
      const rows = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash)).limit(1)
      return rows[0] ? toRecord(rows[0]) : null
    },

    rotateRefresh(oldId, next, now) {
      return db.transaction(async (tx) => {
        const revoked = await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(and(eq(refreshTokens.id, oldId), isNull(refreshTokens.revokedAt)))
          .returning({ id: refreshTokens.id })
        if (revoked.length !== 1) return false
        await tx.insert(refreshTokens).values(next)
        return true
      })
    },

    async revokeFamily(familyId, now) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
    },

    async updateProfile(userId, profile) {
      return db.transaction(async (tx) => {
        const rows = await tx.update(users).set({ name: profile.name }).where(eq(users.id, userId)).returning({ studioId: users.studioId })
        const row = rows[0]
        if (!row) return false
        await tx.update(studios).set({ name: profile.studioName }).where(eq(studios.id, row.studioId))
        return true
      })
    },

    async changePassword(userId, passwordHash, now) {
      return db.transaction(async (tx) => {
        const rows = await tx.update(users).set({ passwordHash }).where(eq(users.id, userId)).returning({ id: users.id })
        if (rows.length === 0) return false
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
        return true
      })
    },
  }
}
