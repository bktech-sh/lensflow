// Membaca folder Drive publik dengan API key server.
import { DriveError, expandSelection, type Expansion, type FolderRef } from '@memora/shared'
import { DRIVE_API, type FetchFn } from './drive.js'

export interface FolderSource {
  apiKey: string
  fetchFn?: FetchFn
}

const FOLDER_MIME = 'application/vnd.google-apps.folder'
/** Pohon subfolder yang sangat lebar tidak boleh membuat server memanggil Google tanpa batas. */
const MAX_REQUESTS = 100
const TIMEOUT_MS = 30_000

const NOT_PUBLIC = 'Folder tidak bisa dibuka. Pastikan link benar dan aksesnya "Siapa saja yang memiliki link".'

/** Pesan aman untuk fotografer, dengan status HTTP jawaban API. */
export class FolderError extends Error {
  constructor(
    readonly status: 422 | 502,
    message: string
  ) {
    super(message)
  }
}

export async function readFolder(source: FolderSource, ref: FolderRef): Promise<{ name: string; expansion: Expansion }> {
  const f = source.fetchFn ?? fetch
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const headers: Record<string, string> = { 'X-goog-api-key': source.apiKey }
  if (ref.resourceKey) headers['X-Goog-Drive-Resource-Keys'] = `${ref.id}/${ref.resourceKey}`

  let requests = 0
  const limited: FetchFn = (input, init) => {
    if (++requests > MAX_REQUESTS) throw new FolderError(422, 'Folder punya terlalu banyak subfolder. Pilih folder yang lebih kecil.')
    return f(input, init)
  }
  const fail = (status: number): FolderError => {
    if (status === 403 || status === 404) return new FolderError(422, NOT_PUBLIC)
    // Misalnya API key salah (400). Status saja: tanpa key, ID folder, atau isi jawaban.
    console.error(`[drive] baca folder gagal, HTTP ${status || 'tidak ada jawaban'}`)
    return new FolderError(502, 'Google Drive sedang tidak bisa dihubungi. Coba lagi sebentar.')
  }

  try {
    // Tanpa pemeriksaan ini, folder privat bisa terbaca sebagai folder kosong.
    const res = await limited(`${DRIVE_API}/files/${encodeURIComponent(ref.id)}?fields=name,mimeType`, { headers, signal })
    if (!res.ok) throw fail(res.status)
    const meta = (await res.json()) as { name?: string; mimeType?: string }
    if (meta.mimeType !== FOLDER_MIME) throw new FolderError(422, 'Link itu bukan folder. Tempel link folder, bukan link satu file.')
    const expansion = await expandSelection([{ id: ref.id, mimeType: FOLDER_MIME }], headers, limited, signal)
    return { name: meta.name ?? '', expansion }
  } catch (e) {
    if (e instanceof FolderError) throw e
    if (e instanceof DriveError) throw fail(e.status)
    throw fail(0)
  }
}
