import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { inviteCodes, refreshTokens, studios, users } from '../db/schema.js'
import type { AuthStore, NewRefresh, RefreshRecord, RegisterGoogleResult, RegisterResult, UserRecord } from './store.js'

/** Pembatal transaksi: melempar ini membuat Drizzle membatalkan semua perubahan, lalu ditangkap di luar. */
class Abort extends Error {
  constructor(readonly reason: 'invalid_code' | 'email_taken') {
    super(reason)
  }
}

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

    async registerWithGoogle(i): Promise<RegisterGoogleResult> {
      try {
        return await db.transaction(async (tx) => {
          let studioId: string | undefined
          for (let attempt = 0; attempt < 4 && !studioId; attempt++) {
            const rows = await tx
              .insert(studios)
              .values({ slug: i.newSlug(), name: i.studioName })
              .onConflictDoNothing({ target: studios.slug })
              .returning({ id: studios.id })
            studioId = rows[0]?.id
          }
          if (!studioId) throw new Error('gagal membuat studio')
          // Tanpa target: menangkap tabrakan di indeks unik email maupun google_sub, lalu membatalkan seluruh transaksi.
          const created = await tx
            .insert(users)
            .values({ studioId, email: i.email, name: i.name, passwordHash: null, googleSub: i.sub, termsAcceptedAt: i.now })
            .onConflictDoNothing()
            .returning({ id: users.id })
          if (created.length !== 1) throw new Abort('email_taken')
          return { ok: true as const, user: { id: created[0]!.id, email: i.email, name: i.name, passwordHash: null, googleSub: i.sub, studioId, studioName: i.studioName } }
        })
      } catch (e) {
        if (e instanceof Abort) return { ok: false, reason: 'taken' }
        throw e
      }
    },

    async inviteUsable(codeHash, now) {
      const rows = await db
        .select({ id: inviteCodes.id })
        .from(inviteCodes)
        .where(usableInvite(codeHash, now))
        .limit(1)
      return rows.length === 1
    },

    async registerWithInvite(i): Promise<RegisterResult> {
      try {
        return await db.transaction(async (tx) => {
          const claimed = await tx
            .update(inviteCodes)
            .set({ usedCount: sql`${inviteCodes.usedCount} + 1` })
            .where(usableInvite(i.codeHash, i.now))
            .returning({ id: inviteCodes.id })
          if (claimed.length !== 1) throw new Abort('invalid_code')

          let studioId: string | undefined
          for (let attempt = 0; attempt < 4 && !studioId; attempt++) {
            const rows = await tx
              .insert(studios)
              .values({ slug: i.newSlug(), name: i.studioName })
              .onConflictDoNothing({ target: studios.slug })
              .returning({ id: studios.id })
            studioId = rows[0]?.id
          }
          if (!studioId) throw new Error('gagal membuat studio')

          const created = await tx
            .insert(users)
            .values({ studioId, email: i.email, name: i.name, passwordHash: i.passwordHash, inviteId: claimed[0]!.id })
            .onConflictDoNothing({ target: users.email })
            .returning({ id: users.id })
          if (created.length !== 1) throw new Abort('email_taken')

          return {
            ok: true as const,
            user: { id: created[0]!.id, email: i.email, name: i.name, passwordHash: i.passwordHash, googleSub: null, studioId, studioName: i.studioName },
          }
        })
      } catch (e) {
        if (e instanceof Abort) return { ok: false, reason: e.reason }
        throw e
      }
    },
  }
}

/** Kode yang masih bisa dipakai: ada, belum dicabut, belum kedaluwarsa, jatah belum habis. */
function usableInvite(codeHash: string, now: Date) {
  return and(
    eq(inviteCodes.codeHash, codeHash),
    isNull(inviteCodes.revokedAt),
    or(isNull(inviteCodes.expiresAt), gt(inviteCodes.expiresAt, now)),
    lt(inviteCodes.usedCount, inviteCodes.maxUses)
  )
}
