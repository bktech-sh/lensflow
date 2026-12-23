export interface Email {
  to: string
  subject: string
  text: string
  /** Versi bergaya. Bila kosong hanya teks yang dikirim. */
  html?: string
  /** Kunci agar percobaan ulang setelah timeout tidak mengirim ganda, bila penyedia mendukungnya. */
  idempotencyKey?: string
}

export interface EmailSender {
  send(email: Email): Promise<void>
}

/** Kegagalan yang tidak akan sembuh dengan mengulang (alamat ditolak, kunci salah). Notifier langsung menyerah. */
export class PermanentSendError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PermanentSendError'
  }
}

type FetchFn = (url: string, init: RequestInit) => Promise<Response>

/**
 * Pengirim lewat API Resend (POST /emails). Format permintaan mengikuti dokumentasi Resend dari ingatan dan belum
 * dicoba ke layanan asli. Pesan galat tidak pernah memuat kunci API.
 */
export function createResendSender(opts: { apiKey: string; from: string; fetchFn?: FetchFn; timeoutMs?: number }): EmailSender {
  const { apiKey, from, fetchFn = fetch, timeoutMs = 10_000 } = opts
  return {
    async send(email) {
      let res: Response
      try {
        res = await fetchFn('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            ...(email.idempotencyKey ? { 'Idempotency-Key': email.idempotencyKey } : {}),
          },
          body: JSON.stringify({ from, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch {
        throw new Error('tidak bisa menghubungi penyedia email')
      }
      if (res.ok) return
      // 4xx (selain 408 dan 429) tidak akan berhasil bila diulang. 5xx dan lainnya layak dicoba lagi.
      const permanent = res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429
      const message = `penyedia email menjawab ${res.status}`
      throw permanent ? new PermanentSendError(message) : new Error(message)
    },
  }
}
