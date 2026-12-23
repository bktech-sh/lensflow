import { randomUUID } from 'node:crypto'
import { quotaCheck, type PlanId } from '@memora/shared'
import type { ClientRow, GalleryByToken, GalleryFull, GalleryRow, GalleryStore, GallerySummary, PhotoPatch, PhotoRow } from './store.js'

/** Implementasi di memori, hanya untuk tes. Meniru aturan isolasi studio dari store asli. */
export function createMemoryGalleryStore() {
  const gals = new Map<string, GalleryRow>()
  const phs = new Map<string, PhotoRow>()
  /** galleryId -> posisi foto terpilih */
  const picks = new Map<string, Set<number>>()
  const cls = new Map<string, ClientRow & { studioId: string }>()
  const clientOf = (studioId: string, id: string | null): ClientRow | null => {
    const c = id ? cls.get(id) : undefined
    if (!c || c.studioId !== studioId) return null
    const { studioId: _s, ...row } = c
    return row
  }
  const studioNames = new Map<string, string>()
  const studioLogos = new Map<string, string>()
  const studioColors = new Map<string, string>()
  const studioPlans = new Map<string, PlanId>()
  const planOf = (studioId: string): PlanId => studioPlans.get(studioId) ?? 'free'
  const inGallery = (id: string) => [...phs.values()].filter((p) => p.galleryId === id).sort((a, b) => a.position - b.position)

  const store: GalleryStore = {
    async listForStudio(studioId) {
      return [...gals.values()]
        .filter((g) => g.studioId === studioId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((g): GallerySummary => {
          const ps = inGallery(g.id)
          return {
            ...g,
            total: ps.length,
            ready: ps.filter((p) => p.status === 'ready').length,
            failed: ps.filter((p) => p.status === 'failed').length,
            cover: ps.filter((p) => p.status === 'ready').sort((a, b) => a.position - b.position)[0]?.position ?? null,
            selectedPositions: [...(picks.get(g.id) ?? [])],
          }
        })
    },
    async getForStudio(studioId, id): Promise<GalleryFull | null> {
      const g = gals.get(id)
      if (!g || g.studioId !== studioId) return null
      return { gallery: g, photos: inGallery(id), selectedPositions: [...(picks.get(id) ?? [])], client: clientOf(studioId, g.clientId) }
    },
    async insertGallery(studioId, input, driveFileIds) {
      const g: GalleryRow = {
        id: randomUUID(), studioId, sourceFolderId: null, ...input, clientId: input.clientId ?? null, status: 'processing', error: null,
        submittedAt: null, submittedPositions: null, selectionUpdatedAt: null, accessClosedAt: null, createdAt: new Date(Date.now() + gals.size),
      }
      gals.set(g.id, g)
      driveFileIds.forEach((driveFileId, position) => {
        const p: PhotoRow = {
          id: randomUUID(), galleryId: g.id, position, driveFileId, originalName: null,
          status: 'processing', error: null, width: null, height: null,
        }
        phs.set(p.id, p)
      })
      return g
    },
    async createWithinQuota(studioId, input, driveFileIds) {
      // Tanpa await antara hitungan dan penyisipan: setara dengan transaksi yang mengunci studio.
      const used = await store.usageForStudio(studioId)
      const denial = quotaCheck(used.plan, used, driveFileIds.length)
      if (denial) return { ok: false as const, plan: used.plan, denial }
      return { ok: true as const, gallery: await store.insertGallery(studioId, input, driveFileIds) }
    },
    async usageForStudio(studioId) {
      const mine = [...gals.values()].filter((g) => g.studioId === studioId)
      const ids = new Set(mine.map((g) => g.id))
      return { plan: planOf(studioId), galleries: mine.length, photos: [...phs.values()].filter((p) => ids.has(p.galleryId)).length }
    },
    async getStudioColor(studioId) {
      return studioColors.get(studioId) ?? null
    },
    async setStudioColor(studioId, color) {
      if (color) studioColors.set(studioId, color)
      else studioColors.delete(studioId)
    },
    async getStudioLogo(studioId) {
      return studioLogos.get(studioId) ?? null
    },
    async setStudioLogo(studioId, version) {
      if (version) studioLogos.set(studioId, version)
      else studioLogos.delete(studioId)
    },
    async getByClientToken(token): Promise<GalleryByToken | null> {
      const g = [...gals.values()].find((x) => x.clientToken === token)
      if (!g) return null
      return { gallery: g, studioName: studioNames.get(g.studioId) ?? 'Studio', studioLogo: studioLogos.get(g.studioId) ?? null, studioColor: studioColors.get(g.studioId) ?? null, photos: inGallery(g.id), selectedPositions: [...(picks.get(g.id) ?? [])] }
    },
    async replaceSelection(galleryId, positions, now) {
      const ready = new Set(inGallery(galleryId).filter((p) => p.status === 'ready').map((p) => p.position))
      const kept = [...new Set(positions)].filter((n) => ready.has(n)).sort((a, b) => a - b)
      picks.set(galleryId, new Set(kept))
      const g = gals.get(galleryId)
      if (g) g.selectionUpdatedAt = now
      return kept
    },
    async submitSelection(galleryId, now) {
      const g = gals.get(galleryId)
      const kept = [...(picks.get(galleryId) ?? [])].sort((a, b) => a - b)
      if (g) ((g.submittedAt = now), (g.submittedPositions = kept))
      return kept
    },
    async photosWithStatus(galleryId, status) {
      return inGallery(galleryId).filter((p) => p.status === status)
    },
    async updatePhoto(photoId, patch: PhotoPatch) {
      const p = phs.get(photoId)
      if (!p) return
      const { objectKeyFull: _f, objectKeyThumb: _t, ...rest } = patch
      Object.assign(p, rest)
    },
    async requeueFailedPhotos(galleryId) {
      let n = 0
      for (const p of inGallery(galleryId)) if (p.status === 'failed') ((p.status = 'processing'), (p.error = null), n++)
      return n
    },
    async updateGallery(galleryId, patch) {
      const g = gals.get(galleryId)
      if (g) Object.assign(g, patch)
    },
    async deleteGallery(studioId, galleryId) {
      const g = gals.get(galleryId)
      if (!g || g.studioId !== studioId) return false
      gals.delete(galleryId)
      for (const [pid, p] of phs) if (p.galleryId === galleryId) phs.delete(pid)
      picks.delete(galleryId)
      return true
    },
    async listClients(studioId) {
      return [...cls.values()]
        .filter((c) => c.studioId === studioId)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ ...clientOf(studioId, c.id)!, galleries: [...gals.values()].filter((g) => g.clientId === c.id).length }))
    },
    async getClient(studioId, id) {
      return clientOf(studioId, id)
    },
    async insertClient(studioId, data) {
      const id = randomUUID()
      cls.set(id, { id, studioId, ...data })
      return clientOf(studioId, id)!
    },
    async updateClient(studioId, id, data) {
      if (!clientOf(studioId, id)) return false
      cls.set(id, { id, studioId, ...data })
      return true
    },
    async deleteClient(studioId, id) {
      if (!clientOf(studioId, id)) return false
      cls.delete(id)
      for (const g of gals.values()) if (g.clientId === id) g.clientId = null
      return true
    },
    async setGalleryClient(galleryId, clientId) {
      const g = gals.get(galleryId)
      if (g) g.clientId = clientId
    },
    async failInterrupted() {
      let photos = 0, galleries = 0
      for (const p of phs.values()) if (p.status === 'processing') ((p.status = 'failed'), (p.error = 'server dimulai ulang saat memproses'), photos++)
      for (const g of gals.values()) if (g.status === 'processing') ((g.status = 'failed'), (g.error = 'server dimulai ulang saat memproses'), galleries++)
      return { galleries, photos }
    },
  }
  return {
    store,
    galleries: gals,
    /** Untuk tes: nama studio yang tampil di halaman klien. */
    setStudioName: (studioId: string, name: string) => studioNames.set(studioId, name),
    /** Untuk tes: paket studio (bawaan 'free', seperti di database). */
    setStudioPlan: (studioId: string, plan: PlanId) => studioPlans.set(studioId, plan),
    photos: phs,
    /** Untuk tes: simulasikan klien memilih foto dan mengirim. */
    pick(galleryId: string, positions: number[], submit = false) {
      picks.set(galleryId, new Set(positions))
      const g = gals.get(galleryId)
      if (g && submit) ((g.submittedAt = new Date()), (g.submittedPositions = [...positions]))
    },
  }
}
