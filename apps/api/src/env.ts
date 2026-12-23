import { z } from 'zod';

const schema = z
  .object({
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'harus diawali postgresql://'),
    JWT_SECRET: z.string().min(32, 'minimal 32 karakter'),
    PORT: z.coerce.number().int().positive().default(3000),
    WEB_ORIGINS: z
      .string()
      .default('http://localhost:5391')
      .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean)),
    /** Client ID OAuth Google (publik). Kosong = login Google dinonaktifkan. */
    GOOGLE_CLIENT_ID: z.string().optional(),
    /** API key Google khusus server (dibatasi ke Drive API) untuk link folder publik. Kosong = fitur mati. */
    DRIVE_API_KEY: z.string().optional(),
    /** true bila dilayani lewat HTTPS: cookie refresh diberi flag Secure. */
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** true bila API di belakang proxy tepercaya (nginx): alamat klien diambil dari X-Forwarded-For. */
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** true = siapa pun dengan akun Google boleh membuat studio sendiri (daftar terbuka). Bawaan mati; matikan lagi bila ada penyalahgunaan. */
    OPEN_SIGNUP: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** Folder penyimpanan gambar bila S3_* tidak dikonfigurasi (hanya untuk pengembangan). */
    DATA_DIR: z.string().default('./data'),
    /** Storage kompatibel S3: Supabase Storage, Cloudflare R2, dan sejenisnya. Empat variabel pertama diisi semua atau kosong semua. */
    S3_ENDPOINT: z.url().optional(),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    /** Region untuk menandatangani permintaan. Supabase: region project (mis. ap-southeast-1). R2: biarkan "auto". */
    S3_REGION: z.string().default('auto'),
    /** Pengirim email notifikasi (Resend). Keduanya diisi atau keduanya kosong. Kosong = notifikasi ditandai skipped. */
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    /** Pengirim antrean notifikasi. Matikan (false) di laptop yang memakai database produksi, supaya tidak mengambil antreannya. */
    /** Email yang boleh membuka dashboard admin (dipisah koma). Kosong = dashboard tidak ada sama sekali. */
    ADMIN_EMAILS: z
      .string()
      .default('')
      .transform((s) => s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)),
    /** Kuota storage paket yang dipakai, dalam GB, untuk menghitung sisa di dashboard admin. */
    STORAGE_QUOTA_GB: z.coerce.number().positive().optional(),
    NOTIFIER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  })
  .superRefine((v, ctx) => {
    const s3 = [v.S3_ENDPOINT, v.S3_BUCKET, v.S3_ACCESS_KEY_ID, v.S3_SECRET_ACCESS_KEY];
    const filled = s3.filter(Boolean).length;
    if (filled !== 0 && filled !== s3.length) {
      ctx.addIssue({ code: 'custom', message: 'variabel S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY harus diisi semua atau dikosongkan semua' });
    }
    if (Boolean(v.RESEND_API_KEY) !== Boolean(v.EMAIL_FROM)) {
      ctx.addIssue({ code: 'custom', message: 'RESEND_API_KEY dan EMAIL_FROM harus diisi keduanya atau dikosongkan keduanya' });
    }
  });

export type Env = z.infer<typeof schema>;

/** Validasi env. Pesan error menyebut nama variabel saja, tidak pernah nilainya. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const res = schema.safeParse(source);
  if (!res.success) {
    const lines = res.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new Error(`Konfigurasi tidak valid:\n${lines.join('\n')}`);
  }
  return res.data;
}
