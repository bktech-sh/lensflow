import { ApiError } from '@/lib/api'

export function explainEmail(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return e.message
    if (e.status === 401) return 'Email atau kata sandi salah.'
    if (e.status === 429) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.'
    if (e.status === 410) return 'Link sudah tidak berlaku. Minta link baru.'
    if (e.status === 403) return 'Pendaftaran sedang ditutup.'
    if (e.status === 503) return 'Pengiriman email belum aktif.'
  }
  return 'Gagal. Coba lagi.'
}
