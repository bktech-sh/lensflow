import { imageSize } from 'image-size'

export const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const IMAGE_MIME = /^image\/(jpeg|png|webp|heic|heif)$/

export type FetchFn = typeof fetch

/** Error dengan pesan yang aman ditampilkan ke fotografer. Error lain (storage, database) hanya masuk log. */
export class PhotoError extends Error {}

/** Token Google fotografer (Picker), atau API key server untuk file yang dibagikan publik. */
export type DriveAuth = string | { apiKey: string }

const authHeaders = (auth: DriveAuth): Record<string, string> =>
  typeof auth === 'string' ? { Authorization: `Bearer ${auth}` } : { 'X-goog-api-key': auth.apiKey }

export interface SourcePhoto {
  name: string
  full: Buffer
  fullType: string
  thumb: Buffer
  thumbType: string
  width: number | null
  height: number | null
}

/** Thumbnail Drive hanya boleh diambil dari host Google. Token fotografer tidak boleh sampai ke host lain. */
export function isGoogleImageHost(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && /(^|\.)(googleusercontent\.com|google\.com)$/.test(u.hostname)
  } catch {
    return false
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createDriveClient(opts: { fetchFn?: FetchFn; apiBase?: string; retryDelayMs?: number } = {}) {
  const f = opts.fetchFn ?? fetch
  const api = opts.apiBase ?? DRIVE_API
  const delay = opts.retryDelayMs ?? 500

  async function withRetry(url: string, auth: DriveAuth | null, retries = 3): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const res = await f(url, { headers: auth ? authHeaders(auth) : {} })
      const retryable = res.status === 429 || res.status === 403 || res.status >= 500
      if (res.ok || !retryable || attempt >= retries) return res
      await sleep(delay * 2 ** attempt)
    }
  }

  async function image(url: string, auth: DriveAuth): Promise<{ buf: Buffer; type: string }> {
    // Thumbnail biasanya publik; bila ditolak, coba sekali dengan token (host sudah divalidasi).
    let res = await withRetry(url, null, 1)
    // API key tidak pernah dikirim ke host gambar.
    if (!res.ok && typeof auth === 'string') res = await withRetry(url, auth, 1)
    if (!res.ok) throw new PhotoError(`thumbnail HTTP ${res.status}`)
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim()
    if (!/^image\/(jpeg|png|webp)$/.test(type)) throw new PhotoError('thumbnail bukan gambar yang didukung')
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > MAX_IMAGE_BYTES) throw new PhotoError('thumbnail terlalu besar')
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > MAX_IMAGE_BYTES) throw new PhotoError('thumbnail terlalu besar')
    return { buf, type }
  }

  return {
    /** Ambil nama file dan dua ukuran thumbnail. Melempar Error dengan pesan yang aman ditampilkan ke fotografer. */
    async fetchPhoto(auth: DriveAuth, driveFileId: string): Promise<SourcePhoto> {
      const metaUrl = `${api}/files/${encodeURIComponent(driveFileId)}?fields=id,name,mimeType,thumbnailLink`
      const mres = await withRetry(metaUrl, auth)
      if (mres.status === 401) throw new PhotoError('izin Google kedaluwarsa; coba lagi dengan login ulang')
      if (mres.status === 404) throw new PhotoError('file tidak ditemukan atau tidak bisa diakses')
      if (!mres.ok) throw new PhotoError(`metadata HTTP ${mres.status}`)
      const meta = (await mres.json()) as { name?: string; mimeType?: string; thumbnailLink?: string }
      if (!meta.mimeType || !IMAGE_MIME.test(meta.mimeType)) throw new PhotoError('bukan file foto')
      if (!meta.thumbnailLink) throw new PhotoError('Drive belum membuat thumbnail untuk file ini')
      if (!isGoogleImageHost(meta.thumbnailLink)) throw new PhotoError('alamat thumbnail tidak dikenali')

      const base = meta.thumbnailLink.replace(/=s\d+(-c)?$/, '')
      const full = await image(`${base}=s1600`, auth)
      const thumb = await image(`${base}=s400`, auth)
      let width: number | null = null
      let height: number | null = null
      try {
        const dim = imageSize(full.buf)
        width = dim.width ?? null
        height = dim.height ?? null
      } catch {
        /* ukuran tidak terbaca: tampil tanpa rasio */
      }
      return { name: meta.name ?? '', full: full.buf, fullType: full.type, thumb: thumb.buf, thumbType: thumb.type, width, height }
    },
  }
}
export type DriveClient = ReturnType<typeof createDriveClient>
