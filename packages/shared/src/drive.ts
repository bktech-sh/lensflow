// Membaca isi folder Google Drive menjadi daftar ID foto. Dipakai web (Picker) dan API (link folder publik).

export interface FolderRef {
  id: string
  /** Sebagian folder lama yang dibagikan lewat link juga mensyaratkan kunci ini. */
  resourceKey?: string
}

/** Mengambil ID folder dari link Google Drive (atau ID mentah). Null bila bukan link folder Drive. */
export function parseFolderLink(input: string): FolderRef | null {
  const text = input.trim()
  if (/^[A-Za-z0-9_-]{20,}$/.test(text)) return { id: text }
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') return null
  const id = /\/folders\/([A-Za-z0-9_-]+)/.exec(url.pathname)?.[1] ?? (url.pathname === '/open' ? url.searchParams.get('id') : null)
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null
  const resourceKey = url.searchParams.get('resourcekey')
  return resourceKey && /^[A-Za-z0-9_-]+$/.test(resourceKey) ? { id, resourceKey } : { id }
}

/** Sama dengan batas di API (createGalleryInput). */
export const MAX_PHOTOS = 2000
export const MAX_DEPTH = 3

const FOLDER_MIME = 'application/vnd.google-apps.folder'
const IMAGE_MIME = /^image\/(jpeg|png|webp|heic|heif)$/
// JPG dari kamera kadang ditandai Drive sebagai application/octet-stream, jadi ekstensi ikut dipakai.
const IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif)$/i
const SAFE_ID = /^[A-Za-z0-9_-]+$/

export interface PickedDoc {
  id: string
  mimeType: string
  name?: string | undefined
}

export interface Expansion {
  ids: string[]
  folders: number
  files: number
  /** Subfolder yang tidak dibuka karena lebih dalam dari MAX_DEPTH. */
  tooDeep: number
  /** Jumlah file yang dilewati per jenis (mis. { ARW: 24 }). */
  skipped: Record<string, number>
  /** Pencarian dihentikan karena foto sudah melebihi MAX_PHOTOS. */
  overLimit: boolean
}

export class DriveError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'DriveError'
    this.status = status
  }
}

export function isImageFile(f: { mimeType: string; name?: string | undefined }): boolean {
  return IMAGE_MIME.test(f.mimeType) || IMAGE_EXT.test(f.name ?? '')
}

function extOf(f: { mimeType: string; name?: string | undefined }): string {
  const m = /\.([^.]+)$/.exec(f.name ?? '')
  return (m?.[1] ?? f.mimeType.split('/').pop() ?? 'lain').toUpperCase()
}

function driveMessage(status: number): string {
  if (status === 401) return 'Izin Google sudah habis. Pilih ulang dari Drive.'
  if (status === 403 || status === 429) return 'Google membatasi permintaan. Tunggu sebentar lalu coba lagi.'
  if (status === 404) return 'Folder tidak ditemukan atau tidak bisa dibuka dengan izin ini.'
  return `Drive menjawab HTTP ${status}.`
}

/** Mengubah pilihan Picker (folder dan atau foto) menjadi daftar ID foto, sampai MAX_DEPTH tingkat. */
export async function expandSelection(
  docs: PickedDoc[],
  /** Token akses Google (Picker), atau header sendiri (folder publik dengan API key). */
  auth: string | Record<string, string>,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<Expansion> {
  const seen = new Set<string>()
  const out: Expansion = { ids: [], folders: 0, files: 0, tooDeep: 0, skipped: {}, overLimit: false }

  const add = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    out.ids.push(id)
    if (out.ids.length > MAX_PHOTOS) out.overLimit = true
  }

  async function walk(folderId: string, depth: number): Promise<void> {
    if (!SAFE_ID.test(folderId)) throw new DriveError(404, driveMessage(404))
    let pageToken = ''
    do {
      if (out.overLimit) return
      const params = new URLSearchParams({
        q: `'${folderId}' in parents and trashed=false`,
        fields: 'nextPageToken,files(id,name,mimeType)',
        pageSize: '1000',
        orderBy: 'folder,name_natural',
      })
      if (pageToken) params.set('pageToken', pageToken)
      const init: RequestInit = { headers: typeof auth === 'string' ? { Authorization: `Bearer ${auth}` } : auth }
      if (signal) init.signal = signal
      const res = await fetchFn(`https://www.googleapis.com/drive/v3/files?${params}`, init)
      if (!res.ok) throw new DriveError(res.status, driveMessage(res.status))
      const body = (await res.json()) as { nextPageToken?: string; files?: Array<{ id: string; name?: string; mimeType: string }> }
      for (const f of body.files ?? []) {
        if (f.mimeType === FOLDER_MIME) {
          out.folders++
          if (depth < MAX_DEPTH) await walk(f.id, depth + 1)
          else out.tooDeep++
        } else {
          out.files++
          if (isImageFile(f)) add(f.id)
          else out.skipped[extOf(f)] = (out.skipped[extOf(f)] ?? 0) + 1
        }
      }
      pageToken = body.nextPageToken ?? ''
    } while (pageToken)
  }

  for (const d of docs) {
    if (d.mimeType === FOLDER_MIME) await walk(d.id, 1)
    else if (isImageFile(d)) {
      out.files++
      add(d.id)
    } else {
      out.files++
      out.skipped[extOf(d)] = (out.skipped[extOf(d)] ?? 0) + 1
    }
  }
  return out
}

/** Satu kalimat yang menjelaskan hasil pembukaan folder, terutama saat hasilnya kosong atau sebagian dilewati. */
export function describeExpansion(e: Expansion): string {
  const parts: string[] = []
  const skipped = Object.entries(e.skipped).sort((a, b) => b[1] - a[1])
  if (e.files === 0 && e.folders === 0) parts.push('Tidak ada isi yang terbaca. Folder kosong, atau izin belum cukup untuk membuka isinya.')
  if (skipped.length) parts.push(`Dilewati karena bukan JPG, PNG, WebP, atau HEIC: ${skipped.map(([k, n]) => `${n} × ${k}`).join(', ')}.`)
  if (e.tooDeep) parts.push(`${e.tooDeep} subfolder lebih dalam dari ${MAX_DEPTH} tingkat tidak dibuka.`)
  if (e.overLimit) parts.push(`Lebih dari ${MAX_PHOTOS} foto. Pilih folder yang lebih kecil.`)
  return parts.join(' ')
}
