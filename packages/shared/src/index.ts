import { z } from 'zod';

/** Status pemrosesan galeri dan foto. */
export const processingStatus = z.enum(['processing', 'ready', 'failed']);
export type ProcessingStatus = z.infer<typeof processingStatus>;

/** Token link klien: acak, URL-safe, minimal 32 karakter. */
export const clientToken = z.string().regex(/^[A-Za-z0-9_-]{32,}$/, 'token tidak valid');

export const createGalleryInput = z.object({
  title: z.string().trim().min(1).max(120),
  maxSelect: z.number().int().positive().max(5000).nullable().default(null),
  /** ID file Google Drive yang dipilih fotografer. */
  driveFileIds: z.array(z.string().min(1)).min(1).max(2000),
});
export type CreateGalleryInput = z.infer<typeof createGalleryInput>;

/** Fotografer menutup (true) atau membuka (false) akses klien. */
export const setAccessInput = z.object({ closed: z.boolean() });
export type SetAccessInput = z.infer<typeof setAccessInput>;

export const setSelectionInput = z.object({
  /** Posisi foto (0-based) di dalam galeri. */
  selected: z.array(z.number().int().nonnegative()).max(5000),
});
export type SetSelectionInput = z.infer<typeof setSelectionInput>;

/** Jawaban setelah klien mengubah pilihan atau mengirim. */
export const selectionResult = z.object({
  selected: z.array(z.number()),
  submittedAt: z.string().nullable(),
  changedSinceSubmit: z.boolean(),
});
export type SelectionResult = z.infer<typeof selectionResult>;

/** Yang boleh dilihat klien. Nama file asli dan ID Drive tidak pernah ada di sini. */
export const clientGalleryView = z.object({
  title: z.string(),
  studio: z.string(),
  status: processingStatus,
  progress: z.object({ total: z.number(), ready: z.number(), failed: z.number() }),
  maxSelect: z.number().nullable(),
  photos: z.array(z.object({ n: z.number(), w: z.number().nullable(), h: z.number().nullable() })),
  selected: z.array(z.number()),
  submittedAt: z.string().nullable(),
  changedSinceSubmit: z.boolean(),
});
export type ClientGalleryView = z.infer<typeof clientGalleryView>;

export * from './auth';
export * from './plans';

/**
 * Permintaan membuat galeri. `driveAccessToken` adalah token akses Google milik fotografer:
 * hanya dipakai server untuk mengambil foto saat memproses, tidak pernah disimpan.
 */
export const createGalleryRequest = createGalleryInput.extend({
  driveAccessToken: z.string().min(10).max(4096),
});
export type CreateGalleryRequest = z.infer<typeof createGalleryRequest>;

export const retryGalleryRequest = z.object({ driveAccessToken: z.string().min(10).max(4096) });

export const galleryCreated = z.object({ id: z.string(), clientToken: clientToken });
export type GalleryCreated = z.infer<typeof galleryCreated>;

/** Detail galeri untuk fotografer. Boleh memuat nama file asli; klien tidak pernah menerimanya. */
export const galleryDetail = z.object({
  id: z.string(),
  title: z.string(),
  status: processingStatus,
  error: z.string().nullable(),
  maxSelect: z.number().nullable(),
  createdAt: z.string(),
  clientToken: clientToken,
  /** True bila fotografer menutup akses: link klien menolak semua permintaan. */
  accessClosed: z.boolean(),
  submittedAt: z.string().nullable(),
  changedSinceSubmit: z.boolean(),
  progress: z.object({ total: z.number(), ready: z.number(), failed: z.number() }),
  photos: z.array(
    z.object({
      position: z.number(),
      name: z.string().nullable(),
      status: processingStatus,
      error: z.string().nullable(),
      width: z.number().nullable(),
      height: z.number().nullable(),
      selected: z.boolean(),
    })
  ),
  /** Posisi foto yang dikirim klien pada saat terakhir menekan Kirim. */
  submittedPositions: z.array(z.number()),
});
export type GalleryDetail = z.infer<typeof galleryDetail>;

/** Satu baris di daftar galeri milik fotografer. */
export const galleryListItem = z.object({
  id: z.string(),
  title: z.string(),
  status: processingStatus,
  createdAt: z.string(),
  total: z.number().int().nonnegative(),
  ready: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  accessClosed: z.boolean(),
  selectedCount: z.number().int().nonnegative(),
  submittedAt: z.string().nullable(),
  changedSinceSubmit: z.boolean(),
});
export type GalleryListItem = z.infer<typeof galleryListItem>;

/** Pengaturan notifikasi studio. `available` false bila server belum dikonfigurasi untuk mengirim email. */
export const notificationSettings = z.object({
  email: z.string().nullable(),
  available: z.boolean(),
});
export type NotificationSettings = z.infer<typeof notificationSettings>;

export const setNotificationSettingsInput = z.object({
  /** Null mematikan notifikasi. Alamat ini hanya dipakai untuk notifikasi, dan diisi sendiri oleh pemilik studio. */
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).nullable(),
});
export type SetNotificationSettingsInput = z.infer<typeof setNotificationSettingsInput>;
