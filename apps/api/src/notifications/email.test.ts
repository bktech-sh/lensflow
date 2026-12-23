import { describe, expect, it } from 'vitest'
import { createResendSender, PermanentSendError } from './email.js'

const KEY = 're_kunci-rahasia-uji-123'
const mail = { to: 'foto@cila.test', subject: 'Judul', text: 'Isi', idempotencyKey: 'abc:1' }

function sender(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const s = createResendSender({ apiKey: KEY, from: 'Memora <notif@memora.test>', fetchFn: async (url, init) => (calls.push({ url, init }), handler(url, init)) })
  return { s, calls }
}

describe('createResendSender', () => {
  it('mengirim permintaan sesuai format: URL, header, dan body', async () => {
    const { s, calls } = sender(() => new Response('{"id":"x"}', { status: 200 }))
    await s.send(mail)
    expect(calls).toHaveLength(1)
    const { url, init } = calls[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    const h = init.headers as Record<string, string>
    expect(h.Authorization).toBe(`Bearer ${KEY}`)
    expect(h['Content-Type']).toBe('application/json')
    expect(h['Idempotency-Key']).toBe('abc:1')
    expect(JSON.parse(init.body as string)).toEqual({ from: 'Memora <notif@memora.test>', to: ['foto@cila.test'], subject: 'Judul', text: 'Isi' })
    expect(init.signal).toBeInstanceOf(AbortSignal) // ada batas waktu
  })

  it('html ikut dikirim bila ada', async () => {
    const { s, calls } = sender(() => new Response('{}', { status: 200 }))
    await s.send({ ...mail, html: '<p>Isi</p>' })
    expect(JSON.parse(calls[0]!.init.body as string).html).toBe('<p>Isi</p>')
  })

  it('tanpa idempotencyKey, header itu tidak dikirim', async () => {
    const { s, calls } = sender(() => new Response('{}', { status: 200 }))
    await s.send({ to: 'a@b.test', subject: 's', text: 't' })
    expect((calls[0]!.init.headers as Record<string, string>)['Idempotency-Key']).toBeUndefined()
  })

  it.each([400, 401, 403, 404, 422])('status %i dianggap permanen (tidak layak diulang)', async (status) => {
    const { s } = sender(() => new Response('{"message":"ditolak"}', { status }))
    await expect(s.send(mail)).rejects.toBeInstanceOf(PermanentSendError)
  })

  it.each([408, 429, 500, 502, 503])('status %i dianggap sementara (layak diulang)', async (status) => {
    const { s } = sender(() => new Response('{}', { status }))
    const err = await s.send(mail).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err).not.toBeInstanceOf(PermanentSendError)
  })

  it('galat jaringan dianggap sementara', async () => {
    const { s } = sender(() => Promise.reject(new TypeError('fetch failed')))
    const err = await s.send(mail).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err).not.toBeInstanceOf(PermanentSendError)
  })

  it('pesan galat tidak pernah memuat kunci API, alamat penerima, atau isi jawaban penyedia', async () => {
    for (const handler of [() => new Response(`kunci ${KEY} salah untuk foto@cila.test`, { status: 401 }), () => Promise.reject(new Error(`gagal ${KEY}`))]) {
      const { s } = sender(handler)
      const err = (await s.send(mail).catch((e: unknown) => e)) as Error
      for (const secret of [KEY, 'foto@cila.test', 'Bearer']) expect(err.message).not.toContain(secret)
    }
  })
})
