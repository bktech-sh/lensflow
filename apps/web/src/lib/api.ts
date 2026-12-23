import type { z } from 'zod'
import { useAuthStore } from '@/stores/auth-store'
import { API_BASE, refreshSession } from './refresh'

export class ApiError extends Error {
  readonly status: number
  /** Token invoice, bila galeri ditahan menunggu pembayaran. */
  readonly payment: string | undefined
  constructor(status: number, message: string, payment?: string) {
    super(message)
    this.payment = payment
    this.name = 'ApiError'
    this.status = status
  }
}

const BASE = API_BASE

/** Alamat lengkap ke API, untuk <img src> dan sejenisnya. */
export const apiUrl = (path: string) => `${BASE}${path}`

interface Options<S extends z.ZodType | undefined> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Kirim Authorization: Bearer bila ada token. Matikan untuk login/refresh. */
  auth?: boolean
  schema?: S
  signal?: AbortSignal
}

/** Kirim permintaan; kegagalan jaringan menjadi ApiError(0), pembatalan dibiarkan lewat. */
async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${BASE}${path}`, { ...init, credentials: 'include' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, 'Tidak bisa terhubung ke server.')
  }
}

/**
 * Permintaan bertoken dengan perpanjangan sesi diam-diam: bila API menjawab 401 (access token berumur 15 menit),
 * sesi diperpanjang sekali lalu permintaan diulang dengan token baru. 401 berarti ditolak sebelum diproses,
 * jadi mengulang aman, termasuk untuk POST dan DELETE.
 */
async function sendAuthed(path: string, make: (token: string) => RequestInit, auth: boolean): Promise<Response> {
  const used = auth ? useAuthStore.getState().accessToken : ''
  const res = await send(path, make(used))
  if (res.status !== 401 || !used) return res

  const current = useAuthStore.getState().accessToken
  if (!current) return res // sudah keluar selagi permintaan berjalan
  // Token sudah berganti berarti permintaan lain memperpanjang sesi lebih dulu: cukup ulangi dengan token itu.
  if (current === used) {
    const result = await refreshSession({ retryRace: true })
    if (result === 'denied') return res // sesi memang berakhir; pemanggil menerima 401 asli
    if (result === 'error') throw new ApiError(0, 'Sesi belum bisa diperpanjang. Periksa koneksi, lalu coba lagi.')
  }
  const fresh = useAuthStore.getState().accessToken
  if (!fresh) return res
  void res.body?.cancel().catch(() => undefined)
  return send(path, make(fresh))
}

export async function api<S extends z.ZodType | undefined = undefined>(
  path: string,
  { method = 'GET', body, auth = true, schema, signal }: Options<S> = {}
): Promise<S extends z.ZodType ? z.output<S> : unknown> {
  const res = await sendAuthed(
    path,
    (token) => {
      const headers: Record<string, string> = { Accept: 'application/json' }
      // Blob (mis. berkas gambar) dikirim apa adanya; selain itu JSON.
      const raw = body instanceof Blob
      if (body !== undefined) headers['Content-Type'] = raw ? body.type : 'application/json'
      if (auth && token) headers.Authorization = `Bearer ${token}`
      return { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body), signal }
    },
    auth
  )

  if (!res.ok) {
    let message = 'Terjadi kesalahan di server.'
    let payment: string | undefined
    try {
      const data = (await res.json()) as { error?: unknown; payment?: unknown }
      if (typeof data.error === 'string') message = data.error
      if (typeof data.payment === 'string') payment = data.payment
    } catch {
      /* respons bukan JSON */
    }
    throw new ApiError(res.status, message, payment)
  }
  if (res.status === 204) return undefined as never
  const json: unknown = await res.json()
  return (schema ? schema.parse(json) : json) as never
}

/** Ambil berkas biner (gambar pratinjau) dengan token login. <img src> tidak bisa mengirim header Authorization. */
export async function apiBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const res = await sendAuthed(
    path,
    (token) => {
      const headers: Record<string, string> = {}
      if (token) headers.Authorization = `Bearer ${token}`
      return { headers, signal }
    },
    true
  )
  if (!res.ok) throw new ApiError(res.status, 'Gambar tidak bisa dimuat.')
  return res.blob()
}
