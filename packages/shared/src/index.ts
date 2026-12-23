import { z } from 'zod';
import { planId } from './plans';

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
export const setMaxSelectInput = z.object({ maxSelect: z.number().int().positive().max(5000).nullable() });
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
  /** Versi logo studio; null bila belum ada. Default: API lama belum mengirimnya. */
  logo: z.string().nullable().default(null),
  /** Warna tema studio (#rrggbb); null = warna Memora. */
  color: z.string().nullable().default(null),
  status: processingStatus,
  progress: z.object({ total: z.number(), ready: z.number(), failed: z.number() }),
  maxSelect: z.number().nullable(),
  photos: z.array(z.object({ n: z.number(), w: z.number().nullable(), h: z.number().nullable() })),
  selected: z.array(z.number()),
  submittedAt: z.string().nullable(),
  changedSinceSubmit: z.boolean(),
});
export type ClientGalleryView = z.infer<typeof clientGalleryView>;

/** Batas ukuran berkas logo studio yang diterima server. Web mengecilkan gambar dulu sebelum mengirim. */
export const MAX_LOGO_BYTES = 500 * 1024;
export const studioLogo = z.object({ version: z.string().nullable(), color: z.string().nullable().default(null) });
export type StudioLogo = z.infer<typeof studioLogo>;
export const studioColorInput = z.object({
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .transform((v) => v.toLowerCase())
    .nullable(),
});

export * from './auth';
export * from './plans';
export * from './invoice';
export * from './drive';

/**
 * Permintaan membuat galeri. `driveAccessToken` adalah token akses Google milik fotografer:
 * hanya dipakai server untuk mengambil foto saat memproses, tidak pernah disimpan.
 */
export const createGalleryRequest = createGalleryInput.extend({
  driveAccessToken: z.string().min(10).max(4096),
});
export type CreateGalleryRequest = z.infer<typeof createGalleryRequest>;

/** Link folder Drive yang dibagikan "Siapa saja yang memiliki link". Server yang membaca isinya. */
export const folderPreviewRequest = z.object({ folderLink: z.string().trim().min(1).max(500) });

export const createFolderGalleryRequest = createGalleryInput.omit({ driveFileIds: true }).extend(folderPreviewRequest.shape);
export type CreateFolderGalleryRequest = z.infer<typeof createFolderGalleryRequest>;

/** Ringkasan isi folder sebelum galeri dibuat. Tidak memuat ID atau nama file. */
export const folderPreview = z.object({
  name: z.string(),
  photos: z.number().int().nonnegative(),
  folders: z.number(),
  files: z.number(),
  tooDeep: z.number(),
  skipped: z.record(z.string(), z.number()),
  overLimit: z.boolean(),
});
export type FolderPreview = z.infer<typeof folderPreview>;

/** Token tidak perlu untuk galeri dari link folder. */
export const retryGalleryRequest = z.object({ driveAccessToken: z.string().min(10).max(4096).optional() });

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
  /** Asal foto. Opsional supaya web tetap jalan saat API lama masih melayani. */
  source: z.enum(['link', 'picker']).optional(),
  /** True bila fotografer menutup akses: link klien menolak semua permintaan. */
  accessClosed: z.boolean(),
  submittedAt: z.string().nullable(),
  /** Kapan klien terakhir mengubah pilihan. Default: API lama belum mengirimnya. */
  selectionUpdatedAt: z.string().nullable().default(null),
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
  /** Klien galeri ini. Default: API lama belum mengirimnya. */
  client: z.object({ id: z.string(), name: z.string(), whatsapp: z.string() }).nullable().default(null),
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
  /** Posisi foto siap pertama, untuk sampul di dashboard. Null bila belum ada. Default: API lama belum mengirimnya. */
  cover: z.number().int().nonnegative().nullable().default(null),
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

/** Nomor WhatsApp ke bentuk wa.me: hanya angka, diawali kode negara. "0812 3456-789" menjadi "628123456789". Null bila tidak masuk akal. */
export function normalizeWhatsapp(input: string): string | null {
  if (!/^\+?[\d\s().-]+$/.test(input.trim())) return null;
  let n = input.replace(/\D/g, '');
  if (n.startsWith('0')) n = `62${n.slice(1)}`;
  else if (n.startsWith('8')) n = `62${n}`;
  return n.length >= 10 && n.length <= 15 ? n : null;
}

export const clientInput = z.object({
  name: z.string().trim().min(1).max(120),
  location: z.string().trim().max(200).default(''),
  whatsapp: z.string().max(32).transform((v, ctx) => {
    const n = normalizeWhatsapp(v);
    if (!n) ctx.addIssue({ code: 'custom', message: 'nomor WhatsApp tidak valid' });
    return n ?? '';
  }),
});
export type ClientInput = z.input<typeof clientInput>;

export const studioClient = z.object({
  id: z.string(),
  name: z.string(),
  location: z.string(),
  whatsapp: z.string(),
  galleries: z.number().int().nonnegative(),
});
export type StudioClient = z.infer<typeof studioClient>;

export const setGalleryClientInput = z.object({ clientId: z.uuid().nullable() });

/** Ringkasan bisnis untuk admin Memora. Tidak memuat data klien maupun foto. */
export const adminOverview = z.object({
  generatedAt: z.string(),
  studios: z.object({ total: z.number(), today: z.number(), last7: z.number(), last30: z.number(), active30: z.number() }),
  /** Studio baru per 7 hari, dari yang terlama; `start` = awal rentang. */
  weekly: z.array(z.object({ start: z.string(), count: z.number() })),
  funnel: z.object({ registered: z.number(), createdGallery: z.number(), gotSelection: z.number() }),
  galleries: z.object({ total: z.number(), failed: z.number(), submitted: z.number() }),
  photos: z.number(),
  /** `bytes` null bila ukuran storage tidak bisa dibaca; `quotaBytes` null bila kuota belum diisi. */
  storage: z.object({ bytes: z.number().nullable(), quotaBytes: z.number().nullable() }),
  plans: z.object({ free: z.number(), pro: z.number(), unlimited: z.number() }),
  list: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable(),
      plan: planId,
      galleries: z.number(),
      photos: z.number(),
      bytes: z.number().nullable(),
      createdAt: z.string(),
      /** Paket Gratis yang hampir mentok: calon naik paket. */
      nearLimit: z.boolean(),
    })
  ),
});
export type AdminOverview = z.infer<typeof adminOverview>;
