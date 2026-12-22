import { authSession, type AuthSession } from '@lensaflow/shared'
import { useAuthStore } from '@/stores/auth-store'

/** Alamat dasar API. Dipisah dari api.ts supaya refresh tidak membuat impor melingkar. */
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

/** Jeda sebelum mencoba sekali lagi bila refresh ditolak 401, untuk balapan antar tab (lihat refreshSession). */
export const RACE_RETRY_MS = 400

/**
 * - ok: sesi diperpanjang dan token baru sudah ada di store.
 * - denied: API menolak (cookie refresh habis, dicabut, atau tidak ada). Sesi memang berakhir.
 * - error: gagal menjangkau API atau API error. Sesi belum tentu berakhir; jangan keluarkan pengguna.
 */
export type RefreshResult = 'ok' | 'denied' | 'error'

type Attempt = { kind: 'ok'; session: AuthSession } | { kind: 'denied' } | { kind: 'error' }

async function attempt(): Promise<Attempt> {
  try {
    const res = await fetch(`${API_BASE}/api/auth/refresh`, { method: 'POST', headers: { Accept: 'application/json' }, credentials: 'include' })
    if (res.status === 401) return { kind: 'denied' }
    if (!res.ok) return { kind: 'error' }
    const parsed = authSession.safeParse(await res.json())
    return parsed.success ? { kind: 'ok', session: parsed.data } : { kind: 'error' }
  } catch {
    return { kind: 'error' }
  }
}

let inflight: Promise<RefreshResult> | null = null
let generation = 0

/**
 * Perpanjang sesi lewat cookie refresh httpOnly. Panggilan bersamaan berbagi satu permintaan, karena API memutar
 * refresh token pada setiap pemakaian: dua permintaan paralel dari satu tab akan saling membatalkan.
 *
 * `retryRace`: bila ditolak 401, coba sekali lagi setelah jeda singkat. Dua tab yang memperpanjang bersamaan
 * bisa membuat salah satunya ditolak (API menolak token lama dalam jendela 10 detik tanpa menyentuh cookie),
 * padahal cookie di browser sudah berisi token baru dari tab satunya.
 */
export function refreshSession({ retryRace = false }: { retryRace?: boolean } = {}): Promise<RefreshResult> {
  if (inflight) return inflight
  const startedAt = generation
  const run = (async (): Promise<RefreshResult> => {
    let out = await attempt()
    if (out.kind === 'denied' && retryRace) {
      await new Promise((r) => setTimeout(r, RACE_RETRY_MS))
      out = await attempt()
    }
    // Keluar (atau sesi dibatalkan) selagi permintaan berjalan: jangan hidupkan lagi sesi yang sudah ditutup.
    if (startedAt !== generation) return 'denied'
    if (out.kind !== 'ok') return out.kind
    useAuthStore.getState().setSession(out.session)
    return 'ok'
  })()
  const shared: Promise<RefreshResult> = run.finally(() => {
    if (inflight === shared) inflight = null
  })
  inflight = shared
  return shared
}

/** Batalkan refresh yang sedang berjalan dan abaikan hasilnya. Dipanggil saat keluar. */
export function cancelRefresh(): void {
  generation++
  inflight = null
}
