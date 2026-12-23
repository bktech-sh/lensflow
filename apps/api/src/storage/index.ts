import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DeleteObjectsCommand, GetObjectCommand, HeadBucketCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

export interface Storage {
  readonly describe: string
  /** Melempar error bila storage tidak bisa dipakai. Dipanggil saat server start. */
  check(): Promise<void>
  put(key: string, body: Buffer, contentType: string): Promise<void>
  get(key: string): Promise<Buffer | null>
  /**
   * Menghapus semua objek di bawah satu "folder". Prefix wajib berakhir dengan "/" dan tidak boleh kosong,
   * supaya salah panggil tidak bisa menghapus seluruh bucket atau folder tetangga (galleries/ab vs galleries/abc).
   * Mengembalikan jumlah objek yang dihapus. Melempar error bila ada yang gagal dihapus.
   */
  deletePrefix(prefix: string): Promise<number>
}

function assertSafePrefix(prefix: string): void {
  if (!/^[^/][^]*\/$/.test(prefix) || prefix.split('/').some((part) => part === '..' || part === '.')) {
    throw new Error('prefix storage tidak valid')
  }
}

export interface StorageEnv {
  DATA_DIR: string
  S3_ENDPOINT?: string | undefined
  S3_BUCKET?: string | undefined
  S3_ACCESS_KEY_ID?: string | undefined
  S3_SECRET_ACCESS_KEY?: string | undefined
  S3_REGION?: string | undefined
}

export function createStorage(env: StorageEnv): Storage {
  if (env.S3_BUCKET && env.S3_ENDPOINT && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
    return s3Storage({
      bucket: env.S3_BUCKET,
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION ?? 'auto',
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    })
  }
  return localStorage(env.DATA_DIR)
}

/** Storage di layanan yang kompatibel dengan S3 (Supabase Storage, Cloudflare R2, dst.). */
export function s3Storage(cfg: { bucket: string; endpoint: string; region?: string; accessKeyId: string; secretAccessKey: string }, client?: S3Client): Storage {
  const s3 =
    client ??
    new S3Client({
      region: cfg.region ?? 'auto',
      endpoint: cfg.endpoint,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      forcePathStyle: true,
      // Layanan S3-compatible belum tentu mendukung checksum otomatis SDK terbaru; hitung hanya bila API mewajibkan.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  const Bucket = cfg.bucket
  return {
    describe: `S3 bucket "${Bucket}"`,
    async check() {
      await s3.send(new HeadBucketCommand({ Bucket }))
    },
    async put(key, body, contentType) {
      await s3.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }))
    },
    async deletePrefix(prefix) {
      assertSafePrefix(prefix)
      let deleted = 0
      let token: string | undefined
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ...(token ? { ContinuationToken: token } : {}) }))
        const keys = (page.Contents ?? []).map((o) => o.Key).filter((k): k is string => !!k && k.startsWith(prefix))
        if (keys.length > 0) {
          const res = await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }))
          if (res.Errors && res.Errors.length > 0) throw new Error(`gagal menghapus ${res.Errors.length} objek dari storage`)
          deleted += keys.length
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
      return deleted
    },
    async get(key) {
      try {
        const res = await s3.send(new GetObjectCommand({ Bucket, Key: key }))
        return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null
      } catch (e) {
        const err = e as { name?: string; $metadata?: { httpStatusCode?: number } }
        if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null
        throw e
      }
    },
  }
}

export function localStorage(dataDir: string): Storage {
  const root = path.resolve(dataDir)
  // Kunci dibuat oleh server, tapi tetap dijaga agar tidak bisa keluar dari folder data.
  const file = (key: string) => {
    const f = path.resolve(root, key)
    if (!f.startsWith(root + path.sep)) throw new Error('kunci storage tidak valid')
    return f
  }
  return {
    describe: `folder lokal ${dataDir}`,
    async check() {
      await mkdir(root, { recursive: true })
    },
    async put(key, body) {
      const f = file(key)
      await mkdir(path.dirname(f), { recursive: true })
      await writeFile(f, body)
    },
    async deletePrefix(prefix) {
      assertSafePrefix(prefix)
      const dir = file(prefix.slice(0, -1))
      let count = 0
      try {
        count = (await readdir(dir, { recursive: true })).length
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 0
        throw e
      }
      await rm(dir, { recursive: true, force: true })
      return count
    },
    async get(key) {
      try {
        return await readFile(file(key))
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw e
      }
    },
  }
}

/** Penyimpanan di memori untuk tes. */
export function memoryStorage(): Storage & { objects: Map<string, { body: Buffer; contentType: string }> } {
  const objects = new Map<string, { body: Buffer; contentType: string }>()
  return {
    describe: 'memori',
    objects,
    async check() {},
    async put(key, body, contentType) {
      objects.set(key, { body, contentType })
    },
    async get(key) {
      return objects.get(key)?.body ?? null
    },
    async deletePrefix(prefix) {
      assertSafePrefix(prefix)
      let n = 0
      for (const k of [...objects.keys()]) if (k.startsWith(prefix)) (objects.delete(k), n++)
      return n
    },
  }
}

/** Logo satu studio. Satu berkas per studio; unggah baru menimpa yang lama. */
export const studioPrefix = (studioId: string) => `studios/${studioId}/`
export const logoKey = (studioId: string) => `${studioPrefix(studioId)}logo`

/** QRIS studio. Terpisah dari folder logo supaya menghapus logo tidak ikut menghapusnya. */
export const paymentPrefix = (studioId: string) => `payments/${studioId}/`
export const qrisKey = (studioId: string) => `${paymentPrefix(studioId)}qris`

/** Semua gambar satu galeri ada di bawah prefix ini. Garis miring di akhir menjaga galeri lain yang awalnya mirip. */
export const galleryPrefix = (galleryId: string) => `galleries/${galleryId}/`

export const imageKey = (galleryId: string, position: number, size: 'full' | 'thumb') =>
  `galleries/${galleryId}/${position}${size === 'thumb' ? '_t' : ''}.jpg`

/** Mengenali jenis gambar dari byte awalnya. Null bila bukan JPEG, PNG, atau WebP. */
export function sniffImageType(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return null
}
