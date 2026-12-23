import type { GalleryDetail, GalleryListItem } from '@memora/shared'
import type { GalleryFull, GallerySummary } from './store.js'

const sameSet = (a: number[], b: number[]) => a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i])

export function changedSinceSubmit(submittedAt: Date | null, submitted: number[] | null, selected: number[]): boolean {
  return submittedAt !== null && !sameSet(selected, submitted ?? [])
}

export function toListItem(g: GallerySummary): GalleryListItem {
  return {
    id: g.id,
    title: g.title,
    cover: g.cover,
    status: g.status,
    createdAt: g.createdAt.toISOString(),
    total: g.total,
    ready: g.ready,
    failed: g.failed,
    accessClosed: g.accessClosedAt !== null,
    selectedCount: g.selectedPositions.length,
    submittedAt: g.submittedAt?.toISOString() ?? null,
    changedSinceSubmit: changedSinceSubmit(g.submittedAt, g.submittedPositions, g.selectedPositions),
  }
}

export function toDetail({ gallery: g, photos, selectedPositions, client }: GalleryFull): GalleryDetail {
  const picked = new Set(selectedPositions)
  return {
    id: g.id,
    title: g.title,
    status: g.status,
    error: g.error,
    maxSelect: g.maxSelect,
    createdAt: g.createdAt.toISOString(),
    clientToken: g.clientToken,
    source: g.sourceFolderId ? 'link' : 'picker',
    accessClosed: g.accessClosedAt !== null,
    submittedAt: g.submittedAt?.toISOString() ?? null,
    selectionUpdatedAt: g.selectionUpdatedAt?.toISOString() ?? null,
    changedSinceSubmit: changedSinceSubmit(g.submittedAt, g.submittedPositions, selectedPositions),
    progress: {
      total: photos.length,
      ready: photos.filter((p) => p.status === 'ready').length,
      failed: photos.filter((p) => p.status === 'failed').length,
    },
    photos: photos.map((p) => ({
      position: p.position,
      name: p.originalName,
      status: p.status,
      error: p.error,
      width: p.width,
      height: p.height,
      selected: picked.has(p.position),
    })),
    submittedPositions: g.submittedPositions ?? [],
    client: client ? { id: client.id, name: client.name, whatsapp: client.whatsapp } : null,
  }
}
