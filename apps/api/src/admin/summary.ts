import { PLANS, type AdminOverview, type PlanId } from '@memora/shared'

export interface AdminRows {
  studios: { id: string; name: string; plan: PlanId; createdAt: Date }[]
  users: { studioId: string; email: string; createdAt: Date }[]
  galleries: { id: string; studioId: string; status: 'processing' | 'ready' | 'failed'; createdAt: Date; submittedAt: Date | null }[]
  photoCounts: { galleryId: string; count: number }[]
}

/** Ukuran berkas per folder storage, kunci `galleries/<id>` atau `studios/<id>`. */
export type StorageSizes = Map<string, number>

const DAY = 24 * 60 * 60 * 1000
const WEEKS = 8
/** Hari dihitung menurut WIB. */
const WIB = 7 * 60 * 60 * 1000

export function summarize(rows: AdminRows, sizes: StorageSizes | null, quotaBytes: number | null, now: Date): AdminOverview {
  const t = now.getTime()
  const startOfToday = Math.floor((t + WIB) / DAY) * DAY - WIB
  const within = (d: Date | null, days: number) => d !== null && t - d.getTime() < days * DAY

  const photosOf = new Map(rows.photoCounts.map((p) => [p.galleryId, p.count]))
  const galleriesOf = new Map<string, AdminRows['galleries']>()
  for (const g of rows.galleries) galleriesOf.set(g.studioId, [...(galleriesOf.get(g.studioId) ?? []), g])
  // Email pemilik = akun tertua studio itu.
  const emailOf = new Map<string, string>()
  for (const u of [...rows.users].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()))
    if (!emailOf.has(u.studioId)) emailOf.set(u.studioId, u.email)

  const list = rows.studios
    .map((s) => {
      const own = galleriesOf.get(s.id) ?? []
      const photos = own.reduce((n, g) => n + (photosOf.get(g.id) ?? 0), 0)
      const limit = PLANS[s.plan]
      const ratio = Math.max(
        limit.maxGalleries ? own.length / limit.maxGalleries : 0,
        limit.maxPhotos ? photos / limit.maxPhotos : 0
      )
      return {
        id: s.id,
        name: s.name,
        email: emailOf.get(s.id) ?? null,
        plan: s.plan,
        galleries: own.length,
        photos,
        bytes: sizes ? own.reduce((n, g) => n + (sizes.get(`galleries/${g.id}`) ?? 0), (sizes.get(`studios/${s.id}`) ?? 0) + (sizes.get(`payments/${s.id}`) ?? 0)) : null,
        createdAt: s.createdAt.toISOString(),
        nearLimit: s.plan === 'free' && ratio >= 0.66,
      }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const owners = rows.studios.map((s) => galleriesOf.get(s.id) ?? [])
  return {
    generatedAt: now.toISOString(),
    studios: {
      total: rows.studios.length,
      today: rows.studios.filter((s) => s.createdAt.getTime() >= startOfToday).length,
      last7: rows.studios.filter((s) => within(s.createdAt, 7)).length,
      last30: rows.studios.filter((s) => within(s.createdAt, 30)).length,
      active30: owners.filter((own) => own.some((g) => within(g.createdAt, 30) || within(g.submittedAt, 30))).length,
    },
    weekly: Array.from({ length: WEEKS }, (_, i) => {
      const end = t - (WEEKS - 1 - i) * 7 * DAY
      const start = end - 7 * DAY
      return { start: new Date(start).toISOString(), count: rows.studios.filter((s) => s.createdAt.getTime() > start && s.createdAt.getTime() <= end).length }
    }),
    funnel: {
      registered: rows.studios.length,
      createdGallery: owners.filter((own) => own.length > 0).length,
      gotSelection: owners.filter((own) => own.some((g) => g.submittedAt !== null)).length,
    },
    galleries: {
      total: rows.galleries.length,
      failed: rows.galleries.filter((g) => g.status === 'failed').length,
      submitted: rows.galleries.filter((g) => g.submittedAt !== null).length,
    },
    photos: rows.photoCounts.reduce((n, p) => n + p.count, 0),
    // Total dari isi bucket, termasuk sisa berkas yang tidak lagi dirujuk: itu tetap memakan kuota.
    storage: { bytes: sizes ? [...sizes.values()].reduce((a, b) => a + b, 0) : null, quotaBytes },
    plans: {
      free: rows.studios.filter((s) => s.plan === 'free').length,
      pro: rows.studios.filter((s) => s.plan === 'pro').length,
      unlimited: rows.studios.filter((s) => s.plan === 'unlimited').length,
    },
    list,
  }
}
