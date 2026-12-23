import { and, count, eq, inArray, sql } from 'drizzle-orm'
import { paymentAccountsInput, quotaCheck, type PlanId } from '@memora/shared'
import type { Db } from '../db/client.js'
import { clients, galleries, invoices, photos, selections, studios } from '../db/schema.js'
import type { GalleryByToken, GalleryFull, InvoiceRow, GalleryRow, GalleryStore, GallerySummary, PhotoPatch, PhotoRow } from './store.js'

const galleryCols = {
  id: galleries.id,
  studioId: galleries.studioId,
  title: galleries.title,
  clientId: galleries.clientId,
  maxSelect: galleries.maxSelect,
  status: galleries.status,
  error: galleries.error,
  clientToken: galleries.clientToken,
  submittedAt: galleries.submittedAt,
  submittedPositions: galleries.submittedPositions,
  selectionUpdatedAt: galleries.selectionUpdatedAt,
  accessClosedAt: galleries.accessClosedAt,
  sourceFolderId: galleries.sourceFolderId,
  createdAt: galleries.createdAt,
}
/** Kolom payment_info berisi daftar rekening sebagai JSON. Isi yang tidak terbaca dianggap kosong. */
function parseAccounts(raw: string | null | undefined) {
  try {
    return paymentAccountsInput.parse({ accounts: JSON.parse(raw ?? '[]') }).accounts
  } catch {
    return []
  }
}
const invoiceCols = {
  galleryId: invoices.galleryId,
  seq: invoices.seq,
  year: invoices.year,
  token: invoices.token,
  items: invoices.items,
  paid: invoices.paid,
  dueDate: invoices.dueDate,
  note: invoices.note,
  lockUntil: invoices.lockUntil,
  createdAt: invoices.createdAt,
}
const clientCols = { id: clients.id, name: clients.name, location: clients.location, whatsapp: clients.whatsapp }
const photoCols = {
  id: photos.id,
  galleryId: photos.galleryId,
  position: photos.position,
  driveFileId: photos.driveFileId,
  originalName: photos.originalName,
  status: photos.status,
  error: photos.error,
  width: photos.width,
  height: photos.height,
}

export function createDrizzleGalleryStore(db: Db): GalleryStore {
  const selectedByGallery = async (whereStudio: ReturnType<typeof eq>) => {
    const rows = await db
      .select({ galleryId: selections.galleryId, position: photos.position })
      .from(selections)
      .innerJoin(photos, eq(photos.id, selections.photoId))
      .innerJoin(galleries, eq(galleries.id, selections.galleryId))
      .where(whereStudio)
    const map = new Map<string, number[]>()
    for (const r of rows) map.set(r.galleryId, [...(map.get(r.galleryId) ?? []), r.position])
    return map
  }

  return {
    async listForStudio(studioId) {
      const rows = await db.select(galleryCols).from(galleries).where(eq(galleries.studioId, studioId)).orderBy(sql`${galleries.createdAt} desc`)
      if (rows.length === 0) return []
      const counts = await db
        .select({
          galleryId: photos.galleryId,
          total: sql<number>`count(*)`.mapWith(Number),
          ready: sql<number>`count(*) filter (where ${photos.status} = 'ready')`.mapWith(Number),
          failed: sql<number>`count(*) filter (where ${photos.status} = 'failed')`.mapWith(Number),
          cover: sql<number | null>`min(${photos.position}) filter (where ${photos.status} = 'ready')`,
        })
        .from(photos)
        .innerJoin(galleries, eq(galleries.id, photos.galleryId))
        .where(eq(galleries.studioId, studioId))
        .groupBy(photos.galleryId)
      const byId = new Map(counts.map((c) => [c.galleryId, c]))
      const picked = await selectedByGallery(eq(galleries.studioId, studioId))
      return rows.map((g): GallerySummary => {
        const c = byId.get(g.id)
        return { ...g, total: c?.total ?? 0, ready: c?.ready ?? 0, failed: c?.failed ?? 0, cover: c?.cover ?? null, selectedPositions: picked.get(g.id) ?? [] }
      })
    },

    async getForStudio(studioId, id): Promise<GalleryFull | null> {
      const [gallery] = await db.select(galleryCols).from(galleries).where(and(eq(galleries.id, id), eq(galleries.studioId, studioId))).limit(1)
      if (!gallery) return null
      const rows: PhotoRow[] = await db.select(photoCols).from(photos).where(eq(photos.galleryId, id)).orderBy(photos.position)
      const picked = await selectedByGallery(and(eq(galleries.id, id), eq(galleries.studioId, studioId))!)
      const [client] = gallery.clientId
        ? await db.select(clientCols).from(clients).where(and(eq(clients.id, gallery.clientId), eq(clients.studioId, studioId))).limit(1)
        : []
      return { gallery, photos: rows, selectedPositions: picked.get(id) ?? [], client: client ?? null }
    },

    async insertGallery(studioId, input, driveFileIds): Promise<GalleryRow> {
      return db.transaction(async (tx) => {
        const [g] = await tx.insert(galleries).values({ studioId, ...input }).returning(galleryCols)
        if (!g) throw new Error('gagal membuat galeri')
        await tx.insert(photos).values(driveFileIds.map((driveFileId, position) => ({ galleryId: g.id, position, driveFileId })))
        return g
      })
    },

    async createWithinQuota(studioId, input, driveFileIds) {
      return db.transaction(async (tx) => {
        // Kunci baris studio: pembuatan galeri oleh studio yang sama berjalan satu per satu, jadi hitungan di bawah tidak basi.
        const [studio] = await tx.select({ plan: studios.plan }).from(studios).where(eq(studios.id, studioId)).for('update')
        if (!studio) throw new Error('studio tidak ada')
        const [g] = await tx.select({ n: count() }).from(galleries).where(eq(galleries.studioId, studioId))
        const [p] = await tx
          .select({ n: count() })
          .from(photos)
          .innerJoin(galleries, eq(galleries.id, photos.galleryId))
          .where(eq(galleries.studioId, studioId))
        const denial = quotaCheck(studio.plan, { galleries: g?.n ?? 0, photos: p?.n ?? 0 }, driveFileIds.length)
        if (denial) return { ok: false as const, plan: studio.plan, denial }

        const [row] = await tx.insert(galleries).values({ studioId, ...input }).returning(galleryCols)
        if (!row) throw new Error('gagal membuat galeri')
        await tx.insert(photos).values(driveFileIds.map((driveFileId, position) => ({ galleryId: row.id, position, driveFileId })))
        return { ok: true as const, gallery: row }
      })
    },

    async usageForStudio(studioId) {
      const [studio] = await db.select({ plan: studios.plan }).from(studios).where(eq(studios.id, studioId)).limit(1)
      const [g] = await db.select({ n: count() }).from(galleries).where(eq(galleries.studioId, studioId))
      const [p] = await db
        .select({ n: count() })
        .from(photos)
        .innerJoin(galleries, eq(galleries.id, photos.galleryId))
        .where(eq(galleries.studioId, studioId))
      return { plan: (studio?.plan ?? 'free') as PlanId, galleries: g?.n ?? 0, photos: p?.n ?? 0 }
    },

    async getInvoice(studioId, galleryId) {
      const [row] = await db.select(invoiceCols).from(invoices).where(and(eq(invoices.galleryId, galleryId), eq(invoices.studioId, studioId))).limit(1)
      return (row as InvoiceRow) ?? null
    },
    saveInvoice(studioId, galleryId, input, token, now) {
      return db.transaction(async (tx) => {
        // Kunci baris studio supaya dua invoice baru tidak mendapat nomor yang sama.
        await tx.select({ id: studios.id }).from(studios).where(eq(studios.id, studioId)).for('update')
        const [updated] = await tx.update(invoices).set(input).where(and(eq(invoices.galleryId, galleryId), eq(invoices.studioId, studioId))).returning(invoiceCols)
        if (updated) return updated as InvoiceRow
        const [last] = await tx.select({ n: sql<number>`coalesce(max(${invoices.seq}), 0)::int` }).from(invoices).where(eq(invoices.studioId, studioId))
        const [created] = await tx
          .insert(invoices)
          .values({ ...input, studioId, galleryId, seq: (last?.n ?? 0) + 1, year: now.getUTCFullYear(), token, createdAt: now })
          .returning(invoiceCols)
        return created as InvoiceRow
      })
    },
    async deleteInvoice(studioId, galleryId) {
      const rows = await db.delete(invoices).where(and(eq(invoices.galleryId, galleryId), eq(invoices.studioId, studioId))).returning({ id: invoices.id })
      return rows.length > 0
    },
    async getInvoiceByToken(token) {
      const [row] = await db
        .select({
          ...invoiceCols,
          studioId: galleries.studioId,
          title: galleries.title,
          galleryToken: galleries.clientToken,
          closedAt: galleries.accessClosedAt,
          clientName: clients.name,
          studioName: studios.name,
          studioLogo: studios.logoVersion,
          studioColor: studios.brandColor,
          paymentInfo: studios.paymentInfo,
          qrisVersion: studios.qrisVersion,
        })
        .from(invoices)
        .innerJoin(galleries, eq(galleries.id, invoices.galleryId))
        .innerJoin(studios, eq(studios.id, galleries.studioId))
        .leftJoin(clients, and(eq(clients.id, galleries.clientId), eq(clients.studioId, galleries.studioId)))
        .where(eq(invoices.token, token))
        .limit(1)
      if (!row) return null
      const { studioId, title, galleryToken, closedAt, clientName, studioName, studioLogo, studioColor, paymentInfo, qrisVersion, ...invoice } = row
      return {
        invoice: invoice as InvoiceRow, studioId, title, galleryToken, galleryClosed: closedAt !== null, clientName,
        studioName, studioLogo, studioColor, accounts: parseAccounts(paymentInfo), qrisVersion,
      }
    },
    async getPayment(studioId) {
      const [row] = await db.select({ info: studios.paymentInfo, qris: studios.qrisVersion }).from(studios).where(eq(studios.id, studioId)).limit(1)
      return { accounts: parseAccounts(row?.info), qris: row?.qris ?? null }
    },
    async setPaymentAccounts(studioId, accounts) {
      await db.update(studios).set({ paymentInfo: JSON.stringify(accounts) }).where(eq(studios.id, studioId))
    },
    async setQris(studioId, version) {
      await db.update(studios).set({ qrisVersion: version }).where(eq(studios.id, studioId))
    },
    async getStudioColor(studioId) {
      const [row] = await db.select({ v: studios.brandColor }).from(studios).where(eq(studios.id, studioId)).limit(1)
      return row?.v ?? null
    },
    async setStudioColor(studioId, color) {
      await db.update(studios).set({ brandColor: color }).where(eq(studios.id, studioId))
    },
    async getStudioLogo(studioId) {
      const [row] = await db.select({ v: studios.logoVersion }).from(studios).where(eq(studios.id, studioId)).limit(1)
      return row?.v ?? null
    },
    async setStudioLogo(studioId, version) {
      await db.update(studios).set({ logoVersion: version }).where(eq(studios.id, studioId))
    },

    async getByClientToken(token): Promise<GalleryByToken | null> {
      const [row] = await db
        .select({ ...galleryCols, studioName: studios.name, studioLogo: studios.logoVersion, studioColor: studios.brandColor })
        .from(galleries)
        .innerJoin(studios, eq(studios.id, galleries.studioId))
        .where(eq(galleries.clientToken, token))
        .limit(1)
      if (!row) return null
      const { studioName, studioLogo, studioColor, ...gallery } = row
      const rows: PhotoRow[] = await db.select(photoCols).from(photos).where(eq(photos.galleryId, gallery.id)).orderBy(photos.position)
      const picked = await selectedByGallery(eq(galleries.id, gallery.id))
      const [invoice] = await db.select(invoiceCols).from(invoices).where(eq(invoices.galleryId, gallery.id)).limit(1)
      return { gallery, studioName, studioLogo, studioColor, invoice: (invoice as InvoiceRow) ?? null, photos: rows, selectedPositions: picked.get(gallery.id) ?? [] }
    },

    replaceSelection(galleryId, positions, now) {
      return db.transaction(async (tx) => {
        const chosen = positions.length
          ? await tx
              .select({ id: photos.id, position: photos.position })
              .from(photos)
              .where(and(eq(photos.galleryId, galleryId), eq(photos.status, 'ready'), inArray(photos.position, positions)))
          : []
        await tx.delete(selections).where(eq(selections.galleryId, galleryId))
        if (chosen.length) await tx.insert(selections).values(chosen.map((p) => ({ galleryId, photoId: p.id })))
        await tx.update(galleries).set({ selectionUpdatedAt: now }).where(eq(galleries.id, galleryId))
        return chosen.map((p) => p.position).sort((a, b) => a - b)
      })
    },

    submitSelection(galleryId, now) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select({ position: photos.position })
          .from(selections)
          .innerJoin(photos, eq(photos.id, selections.photoId))
          .where(eq(selections.galleryId, galleryId))
        const positions = rows.map((r) => r.position).sort((a, b) => a - b)
        await tx.update(galleries).set({ submittedAt: now, submittedPositions: positions }).where(eq(galleries.id, galleryId))
        return positions
      })
    },

    photosWithStatus: (galleryId, status) =>
      db.select(photoCols).from(photos).where(and(eq(photos.galleryId, galleryId), eq(photos.status, status))).orderBy(photos.position),

    async updatePhoto(photoId, patch: PhotoPatch) {
      await db.update(photos).set(patch).where(eq(photos.id, photoId))
    },

    async requeueFailedPhotos(galleryId) {
      const rows = await db
        .update(photos)
        .set({ status: 'processing', error: null })
        .where(and(eq(photos.galleryId, galleryId), eq(photos.status, 'failed')))
        .returning({ id: photos.id })
      return rows.length
    },

    async updateGallery(galleryId, patch) {
      await db.update(galleries).set(patch).where(eq(galleries.id, galleryId))
    },

    async deleteGallery(studioId, galleryId) {
      const rows = await db.delete(galleries).where(and(eq(galleries.id, galleryId), eq(galleries.studioId, studioId))).returning({ id: galleries.id })
      return rows.length > 0
    },

    async listClients(studioId) {
      return db
        .select({ ...clientCols, galleries: sql<number>`count(${galleries.id})`.mapWith(Number) })
        .from(clients)
        .leftJoin(galleries, eq(galleries.clientId, clients.id))
        .where(eq(clients.studioId, studioId))
        .groupBy(clients.id)
        .orderBy(sql`lower(${clients.name})`)
    },
    async getClient(studioId, id) {
      const [row] = await db.select(clientCols).from(clients).where(and(eq(clients.id, id), eq(clients.studioId, studioId))).limit(1)
      return row ?? null
    },
    async insertClient(studioId, data) {
      const [row] = await db.insert(clients).values({ studioId, ...data }).returning(clientCols)
      if (!row) throw new Error('gagal menyimpan klien')
      return row
    },
    async updateClient(studioId, id, data) {
      const rows = await db.update(clients).set(data).where(and(eq(clients.id, id), eq(clients.studioId, studioId))).returning({ id: clients.id })
      return rows.length > 0
    },
    async deleteClient(studioId, id) {
      const rows = await db.delete(clients).where(and(eq(clients.id, id), eq(clients.studioId, studioId))).returning({ id: clients.id })
      return rows.length > 0
    },
    async setGalleryClient(galleryId, clientId) {
      await db.update(galleries).set({ clientId }).where(eq(galleries.id, galleryId))
    },

    async failInterrupted() {
      const reason = 'server dimulai ulang saat memproses'
      const p = await db.update(photos).set({ status: 'failed', error: reason }).where(eq(photos.status, 'processing')).returning({ id: photos.id })
      const g = await db.update(galleries).set({ status: 'failed', error: reason }).where(inArray(galleries.status, ['processing'])).returning({ id: galleries.id })
      return { galleries: g.length, photos: p.length }
    },
  }
}
