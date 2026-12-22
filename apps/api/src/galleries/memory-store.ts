import { randomUUID } from 'node:crypto'
import type { GalleryByToken, GalleryFull, GalleryRow, GalleryStore, GallerySummary, PhotoPatch, PhotoRow } from './store.js'

/** Implementasi di memori, hanya untuk tes. Meniru aturan isolasi studio dari store asli. */
export function createMemoryGalleryStore() {
  const gals = new Map<string, GalleryRow>()
  const phs = new Map<string, PhotoRow>()
  /** galleryId -> posisi foto terpilih */
  const picks = new Map<string, Set<number>>()
  const studioNames = new Map<string, string>()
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
            selectedPositions: [...(picks.get(g.id) ?? [])],
          }
        })
    },
    async getForStudio(studioId, id): Promise<GalleryFull | null> {
      const g = gals.get(id)
      if (!g || g.studioId !== studioId) return null
      return { gallery: g, photos: inGallery(id), selectedPositions: [...(picks.get(id) ?? [])] }
    },
    async insertGallery(studioId, input, driveFileIds) {
      const g: GalleryRow = {
        id: randomUUID(), studioId, ...input, status: 'processing', error: null,
        submittedAt: null, submittedPositions: null, accessClosedAt: null, createdAt: new Date(Date.now() + gals.size),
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
    async getByClientToken(token): Promise<GalleryByToken | null> {
      const g = [...gals.values()].find((x) => x.clientToken === token)
      if (!g) return null
      return { gallery: g, studioName: studioNames.get(g.studioId) ?? 'Studio', photos: inGallery(g.id), selectedPositions: [...(picks.get(g.id) ?? [])] }
    },
    async replaceSelection(galleryId, positions, now) {
      const ready = new Set(inGallery(galleryId).filter((p) => p.status === 'ready').map((p) => p.position))
      const kept = [...new Set(positions)].filter((n) => ready.has(n)).sort((a, b) => a - b)
      picks.set(galleryId, new Set(kept))
      void now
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
    photos: phs,
    /** Untuk tes: simulasikan klien memilih foto dan mengirim. */
    pick(galleryId: string, positions: number[], submit = false) {
      picks.set(galleryId, new Set(positions))
      const g = gals.get(galleryId)
      if (g && submit) ((g.submittedAt = new Date()), (g.submittedPositions = [...positions]))
    },
  }
}
