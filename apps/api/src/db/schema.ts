// Skema irisan pertama: studio, pengguna, galeri, foto, pilihan klien.
// Semua tabel memakai RLS tanpa policy: Data API Supabase (anon/authenticated) ditolak semua.
// API kita login sebagai role database dan menegakkan isolasi studio lewat studio_id di setiap query.
import { sql } from 'drizzle-orm';
import {
  check, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

export const processingStatus = pgEnum('processing_status', ['processing', 'ready', 'failed']);
/** Paket studio, menentukan kuota galeri dan foto. Batasnya ada di @memora/shared (PLANS). */
export const studioPlan = pgEnum('studio_plan', ['free', 'pro', 'unlimited']);

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const studios = pgTable('studios', {
  id: id(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  /** Email penerima notifikasi (klien kirim pilihan). Null = notifikasi mati. Diisi sendiri oleh fotografer di Pengaturan. */
  notifyEmail: text('notify_email'),
  plan: studioPlan('plan').notNull().default('free'),
  /** Versi logo studio. Null bila belum unggah. Berkasnya di storage, versi dipakai agar cache browser ikut berganti. */
  logoVersion: text('logo_version'),
  /** Warna tema pilihan studio (#rrggbb); null = warna Memora. */
  brandColor: text('brand_color'),
  /** Daftar rekening dan e-wallet studio (JSON), tampil di invoice. */
  paymentInfo: text('payment_info'),
  /** Versi gambar QRIS studio; null bila belum unggah. */
  qrisVersion: text('qris_version'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('studios_slug_uq').on(t.slug)]).enableRLS();

/**
 * TIDAK DIPAKAI LAGI: pendaftaran dengan kode undangan sudah dihapus. Tabel dibiarkan agar tidak perlu migrasi.
 * used_count naik lewat satu UPDATE bersyarat, jadi kode sekali pakai tidak bisa dipakai dua orang bersamaan.
 */
export const inviteCodes = pgTable('invite_codes', {
  id: id(),
  codeHash: text('code_hash').notNull(),
  /** Catatan admin, mis. untuk siapa kode ini. Tidak tampil ke pendaftar. */
  note: text('note'),
  maxUses: integer('max_uses').notNull().default(1),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('invite_codes_hash_uq').on(t.codeHash),
  check('invite_codes_uses_ck', sql`${t.maxUses} >= 1 and ${t.usedCount} >= 0 and ${t.usedCount} <= ${t.maxUses}`),
]).enableRLS();

export const users = pgTable('users', {
  id: id(),
  studioId: uuid('studio_id').notNull().references(() => studios.id, { onDelete: 'cascade' }),
  email: text('email').notNull(), // disimpan huruf kecil oleh aplikasi
  name: text('name'),
  /** Argon2id. Null untuk akun yang hanya masuk lewat Google. */
  passwordHash: text('password_hash'),
  /** Klaim `sub` Google. Terisi saat login Google pertama dan dikunci ke akun ini. */
  googleSub: text('google_sub'),
  /** Kode undangan yang dipakai saat mendaftar. Null untuk akun buatan admin. Hanya catatan asal akun. */
  inviteId: uuid('invite_id').references(() => inviteCodes.id, { onDelete: 'set null' }),
  /** Kapan pengguna menyetujui Ketentuan Layanan saat mendaftar sendiri (daftar terbuka lewat Google). Null untuk akun buatan admin atau lewat kode undangan. */
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('users_email_uq').on(t.email),
  uniqueIndex('users_google_sub_uq').on(t.googleSub),
  index('users_studio_idx').on(t.studioId),
]).enableRLS();

/** Refresh token disimpan sebagai hash SHA-256. Nilai aslinya hanya ada di cookie httpOnly klien. */
export const refreshTokens = pgTable('refresh_tokens', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  /** Satu keluarga = satu rantai rotasi dari satu login. Dipakai untuk mencabut semuanya saat token lama dipakai ulang. */
  familyId: uuid('family_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash),
  index('refresh_tokens_user_idx').on(t.userId),
  index('refresh_tokens_family_idx').on(t.familyId),
]).enableRLS();

/** Klien milik studio (orang yang difoto). Data pribadi: hanya terlihat oleh studio pemiliknya. */
export const clients = pgTable('clients', {
  id: id(),
  studioId: uuid('studio_id').notNull().references(() => studios.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** Lokasi foto. Boleh kosong. */
  location: text('location').notNull().default(''),
  /** Nomor WhatsApp, hanya angka, diawali kode negara (mis. 62812...). */
  whatsapp: text('whatsapp').notNull(),
  createdAt: createdAt(),
}, (t) => [index('clients_studio_idx').on(t.studioId, t.name)]).enableRLS();

export const galleries = pgTable('galleries', {
  id: id(),
  studioId: uuid('studio_id').notNull().references(() => studios.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  /** Klien galeri ini. Menghapus klien tidak menghapus galerinya. */
  clientId: uuid('client_id').references(() => clients.id, { onDelete: 'set null' }),
  maxSelect: integer('max_select'),
  status: processingStatus('status').notNull().default('processing'),
  error: text('error'),
  /** Token link klien. Acak 192 bit, URL-safe. */
  clientToken: text('client_token').notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  /** Posisi foto saat klien terakhir menekan Kirim, untuk mendeteksi perubahan sesudahnya. */
  submittedPositions: integer('submitted_positions').array(),
  selectionUpdatedAt: timestamp('selection_updated_at', { withTimezone: true }),
  /** Diisi saat fotografer menutup akses klien. Selama terisi, semua rute klien menolak. */
  accessClosedAt: timestamp('access_closed_at', { withTimezone: true }),
  /** Folder Drive publik asal foto. Null untuk galeri dari Picker (mencoba ulang butuh token Google). */
  sourceFolderId: text('source_folder_id'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('galleries_client_token_uq').on(t.clientToken),
  index('galleries_studio_idx').on(t.studioId, t.createdAt),
]).enableRLS();

export const photos = pgTable('photos', {
  id: id(),
  galleryId: uuid('gallery_id').notNull().references(() => galleries.id, { onDelete: 'cascade' }),
  /** Urutan foto di galeri (0-based). Dipakai klien sebagai nomor foto. */
  position: integer('position').notNull(),
  driveFileId: text('drive_file_id').notNull(),
  originalName: text('original_name'),
  status: processingStatus('status').notNull().default('processing'),
  error: text('error'),
  width: integer('width'),
  height: integer('height'),
  objectKeyFull: text('object_key_full'),
  objectKeyThumb: text('object_key_thumb'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('photos_gallery_pos_uq').on(t.galleryId, t.position)]).enableRLS();

export const selections = pgTable('selections', {
  galleryId: uuid('gallery_id').notNull().references(() => galleries.id, { onDelete: 'cascade' }),
  photoId: uuid('photo_id').notNull().references(() => photos.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.galleryId, t.photoId] })]).enableRLS();

/**
 * Antrean notifikasi (outbox). Satu baris = satu pesan yang harus dikirim, tidak terikat saluran tertentu.
 * status: pending (menunggu), sending (sedang diproses; next_attempt_at = batas sewa, lewat dari itu diambil lagi),
 * sent, failed (menyerah), skipped (tidak perlu dikirim lagi, alasan di last_error).
 * Satu pesan yang masih terbuka per dedupe_key: kejadian beruntun digabung, bukan digandakan.
 */
export const notifications = pgTable('notifications', {
  id: id(),
  studioId: uuid('studio_id').notNull().references(() => studios.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  dedupeKey: text('dedupe_key').notNull(),
  payload: jsonb('payload').notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  lastError: text('last_error'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('notifications_open_dedupe_uq').on(t.dedupeKey).where(sql`${t.status} in ('pending', 'sending')`),
  index('notifications_due_idx').on(t.status, t.nextAttemptAt),
  index('notifications_studio_idx').on(t.studioId),
]).enableRLS();

/** Tagihan studio ke kliennya, satu per galeri. Hanya pencatatan; uang tidak lewat Memora. */
export const invoices = pgTable('invoices', {
  id: id(),
  studioId: uuid('studio_id').notNull().references(() => studios.id, { onDelete: 'cascade' }),
  galleryId: uuid('gallery_id').notNull().references(() => galleries.id, { onDelete: 'cascade' }),
  /** Nomor urut per studio, dan tahun saat dibuat. */
  seq: integer('seq').notNull(),
  year: integer('year').notNull(),
  /** Token link invoice. Acak 192 bit, URL-safe. */
  token: text('token').notNull(),
  items: jsonb('items').$type<{ label: string; amount: number }[]>().notNull(),
  paid: integer('paid').notNull().default(0),
  dueDate: text('due_date'),
  note: text('note').notNull().default(''),
  lockUntil: text('lock_until').$type<'none' | 'dp' | 'paid'>().notNull().default('none'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('invoices_gallery_uq').on(t.galleryId),
  uniqueIndex('invoices_token_uq').on(t.token),
  uniqueIndex('invoices_studio_seq_uq').on(t.studioId, t.seq),
]).enableRLS();
