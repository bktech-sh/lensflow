import { z } from 'zod';

/** Paket studio. Pembayaran diurus manual lewat WhatsApp; admin menaikkan paket lewat skrip. */
export const planId = z.enum(['free', 'pro', 'unlimited']);
export type PlanId = z.infer<typeof planId>;

export interface PlanDef {
  name: string;
  /** null = tanpa batas. */
  maxGalleries: number | null;
  maxPhotos: number | null;
}

/** Batas dihitung per studio: jumlah galeri, dan jumlah foto di semua galerinya. */
export const PLANS: Record<PlanId, PlanDef> = {
  free: { name: 'Gratis', maxGalleries: 3, maxPhotos: 300 },
  pro: { name: 'Pro', maxGalleries: 50, maxPhotos: 10_000 },
  unlimited: { name: 'Tanpa batas', maxGalleries: null, maxPhotos: null },
};

export const studioUsage = z.object({
  /** True bila server bisa membaca link folder publik. */
  folderLinkEnabled: z.boolean().optional(),
  plan: planId,
  planName: z.string(),
  limits: z.object({ maxGalleries: z.number().nullable(), maxPhotos: z.number().nullable() }),
  used: z.object({ galleries: z.number(), photos: z.number() }),
});
export type StudioUsage = z.infer<typeof studioUsage>;

export interface QuotaDenial {
  reason: 'galleries' | 'photos';
  limit: number;
  used: number;
}

/**
 * Apakah studio boleh menambah satu galeri berisi `addingPhotos` foto? Mengembalikan null bila boleh.
 * Dipakai server (penentu, di dalam transaksi) dan web (pemeriksaan awal supaya pesannya cepat).
 */
export function quotaCheck(plan: PlanId, used: { galleries: number; photos: number }, addingPhotos: number): QuotaDenial | null {
  const p = PLANS[plan];
  if (p.maxGalleries !== null && used.galleries + 1 > p.maxGalleries) {
    return { reason: 'galleries', limit: p.maxGalleries, used: used.galleries };
  }
  if (p.maxPhotos !== null && used.photos + addingPhotos > p.maxPhotos) {
    return { reason: 'photos', limit: p.maxPhotos, used: used.photos };
  }
  return null;
}

const TAIL = 'Hapus galeri lama atau hubungi admin Memora untuk menaikkan paket.';

export function quotaMessage(plan: PlanId, d: QuotaDenial, addingPhotos: number): string {
  const name = PLANS[plan].name;
  if (d.reason === 'galleries') return `Paket ${name} maksimal ${d.limit} galeri (sudah terpakai ${d.used}). ${TAIL}`;
  return `Paket ${name} maksimal ${d.limit} foto di semua galeri (terpakai ${d.used}, galeri ini menambah ${addingPhotos}). ${TAIL}`;
}

/** Ringkasan satu baris untuk dashboard, mis. "Paket Gratis · 1 dari 3 galeri · 16 dari 300 foto". */
export function usageLine(u: StudioUsage): string {
  const of = (n: number, max: number | null) => (max === null ? `${n}` : `${n} dari ${max}`);
  return `Paket ${u.planName} · ${of(u.used.galleries, u.limits.maxGalleries)} galeri · ${of(u.used.photos, u.limits.maxPhotos)} foto`;
}
