import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, galleryCreated, notificationSettings, selectionResult } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import type { UserRecord } from '../auth/store.js'
import { makeTestApp, post } from '../auth/testing.js'
import { API_KEY, fakeDrive, folderLinkFor } from '../galleries/test-helpers.js'
import { PermanentSendError, type Email, type EmailSender } from './email.js'
import { cleanLine } from './notifier.js'

const PASSWORD = 'kata-sandi-benar-123'
const STUDIO_A = '22222222-2222-4222-8222-222222222222'
const STUDIO_B = '44444444-4444-4444-8444-444444444444'
const MIN = 60_000
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const user = (n: 'a' | 'b'): UserRecord => ({
  id: n === 'a' ? '11111111-1111-4111-8111-111111111111' : '33333333-3333-4333-8333-333333333333',
  email: `${n}@studio.test`, name: n.toUpperCase(), passwordHash: hash, googleSub: null,
  studioId: n === 'a' ? STUDIO_A : STUDIO_B, studioName: `Studio ${n.toUpperCase()}`,
})

async function setup(opts: { emailSender?: EmailSender | null; onSelectionSubmitted?: () => Promise<void> | void } = {}) {
  const drive = fakeDrive({ f0: { name: 'IMG_000.jpg' }, f1: { name: 'IMG_001.jpg' }, f2: { name: 'IMG_002.jpg' } })
  const t = makeTestApp({ driveApiKey: API_KEY, users: [user('a'), user('b')], driveFetch: drive.fetchFn, ...(opts.emailSender !== undefined ? { emailSender: opts.emailSender } : {}), ...(opts.onSelectionSubmitted ? { onSelectionSubmitted: opts.onSelectionSubmitted } : {}) })
  const login = async (n: 'a' | 'b') => authSession.parse(await (await post(t.app, '/api/auth/login', { email: `${n}@studio.test`, password: PASSWORD })).json()).accessToken
  const A = await login('a')
  const B = await login('b')
  const authed = (token: string | null, method: string, path: string, body?: unknown) =>
    t.app.request(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const make = async (title = 'Wedding Cila') => {
    const res = await authed(A, 'POST', '/api/galleries', { title, folderLink: folderLinkFor(['f0', 'f1', 'f2']) })
    const g = galleryCreated.parse(await res.json())
    await t.processor.idle()
    return g
  }
  const put = (token: string, selected: number[]) => t.app.request(`/api/s/${token}/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selected }) })
  const submit = (token: string) => t.app.request(`/api/s/${token}/submit`, { method: 'POST' })
  const setEmail = (email: string | null, token = A) => authed(token, 'PUT', '/api/settings/notifications', { email })
  const rows = () => [...t.notifMem.rows.values()]
  /** Galeri siap, notifikasi aktif, klien memilih dan mengirim. */
  const submitted = async (selected = [0, 1]) => {
    await setEmail('foto@cila.test')
    const g = await make()
    await put(g.clientToken, selected)
    await submit(g.clientToken)
    return g
  }
  return { ...t, A, B, authed, make, put, submit, setEmail, rows, submitted }
}

describe('pengaturan notifikasi: /api/settings/notifications', () => {
  it.each([['GET'], ['PUT']])('%s tanpa token mendapat 401', async (method) => {
    const s = await setup()
    expect((await s.authed(null, method, '/api/settings/notifications', method === 'PUT' ? { email: null } : undefined)).status).toBe(401)
    expect((await s.authed('bukan.jwt.sama-sekali', method, '/api/settings/notifications', method === 'PUT' ? { email: null } : undefined)).status).toBe(401)
  })

  it('bawaan mati; mengisi email menormalkan huruf dan spasi; null mematikan lagi', async () => {
    const s = await setup()
    const get = async () => notificationSettings.parse(await (await s.authed(s.A, 'GET', '/api/settings/notifications')).json())
    expect(await get()).toEqual({ email: null, available: true })
    const res = await s.setEmail('  Foto@Cila.TEST ')
    expect(res.status).toBe(200)
    expect(notificationSettings.parse(await res.json()).email).toBe('foto@cila.test')
    expect((await get()).email).toBe('foto@cila.test')
    expect(res.headers.get('cache-control')).toBe('no-store')
    await s.setEmail(null)
    expect((await get()).email).toBeNull()
  })

  it.each([['bukan email'], [''], ['a@b'], ['x'.repeat(250) + '@cila.test'], [5], [undefined]])('email tidak valid %j ditolak 400 dan tidak mengubah apa pun', async (email) => {
    const s = await setup()
    await s.setEmail('lama@cila.test')
    const res = await s.authed(s.A, 'PUT', '/api/settings/notifications', email === undefined ? {} : { email })
    expect(res.status).toBe(400)
    expect(s.notifMem.emails.get(STUDIO_A)).toBe('lama@cila.test')
  })

  it('terisolasi per studio: studioId di body diabaikan, dan studio lain tidak terlihat atau berubah', async () => {
    const s = await setup()
    await s.setEmail('a@cila.test')
    await s.setEmail('b@lain.test', s.B)
    const res = await s.authed(s.A, 'PUT', '/api/settings/notifications', { email: 'a2@cila.test', studioId: STUDIO_B })
    expect(res.status).toBe(200)
    expect(s.notifMem.emails.get(STUDIO_B)).toBe('b@lain.test')
    expect(s.notifMem.emails.get(STUDIO_A)).toBe('a2@cila.test')
    expect(notificationSettings.parse(await (await s.authed(s.B, 'GET', '/api/settings/notifications')).json()).email).toBe('b@lain.test')
  })

  it('available false bila server belum punya pengirim email', async () => {
    const s = await setup({ emailSender: null })
    expect(notificationSettings.parse(await (await s.authed(s.A, 'GET', '/api/settings/notifications')).json()).available).toBe(false)
  })

  it('menolak body terlalu besar', async () => {
    const s = await setup()
    expect((await s.authed(s.A, 'PUT', '/api/settings/notifications', { email: 'a'.repeat(5000) + '@x.test' })).status).toBe(413)
  })
})

describe('pemicu: klien menekan Kirim pilihan', () => {
  it('notifikasi mati: tidak ada yang masuk antrean', async () => {
    const s = await setup()
    const g = await s.make()
    await s.put(g.clientToken, [0])
    expect((await s.submit(g.clientToken)).status).toBe(200)
    expect(s.rows()).toHaveLength(0)
  })

  it('aktif: satu pesan menunggu, baru terkirim setelah jeda gabung 2 menit', async () => {
    const s = await setup()
    const g = await s.submitted([0, 1])
    expect(s.rows()).toHaveLength(1)
    expect(s.rows()[0]).toMatchObject({ status: 'pending', studioId: STUDIO_A, kind: 'selection_submitted', dedupeKey: `selection:${g.id}`, payload: { galleryId: g.id } })
    expect(s.rows()[0]!.nextAttemptAt.getTime()).toBe(s.clock.t.getTime() + 2 * MIN)
    expect(await s.notifier.tick()).toBe(0)
    expect(s.sentEmails).toHaveLength(0)

    s.advance(2 * MIN)
    expect(await s.notifier.tick()).toBe(1)
    expect(s.sentEmails).toHaveLength(1)
    expect(s.rows()[0]).toMatchObject({ status: 'sent', attempts: 1, lastError: null })
  })

  it('isi email: penerima, jumlah foto, dan tautan dashboard; tanpa token klien, nama file, atau ID Drive', async () => {
    const s = await setup()
    const g = await s.submitted([0, 1])
    s.advance(2 * MIN)
    await s.notifier.tick()
    const mail = s.sentEmails[0]!
    expect(mail.to).toBe('foto@cila.test')
    expect(mail.subject).toBe('Klien memilih 2 foto: Wedding Cila')
    expect(mail.text).toContain('2 foto dipilih')
    expect(mail.text).toContain(`https://app.test/galleries/${g.id}`)
    // Tautan berisi UUID hex yang bisa kebetulan memuat 'f0' atau 'f1' (ID Drive palsu pendek), jadi periksa teks tanpa tautan.
    const withoutLink = (mail.text + '\n' + mail.subject).replace(`https://app.test/galleries/${g.id}`, '<tautan>')
    for (const secret of [g.clientToken, 'IMG_00', 'f0', 'f1', API_KEY, STUDIO_A]) expect(withoutLink, secret).not.toContain(secret)
    expect(mail.idempotencyKey).toMatch(new RegExp(`^${s.rows()[0]!.id}:[0-9a-f]{16}$`))
  })

  it('perubahan beruntun digabung jadi satu email yang mencerminkan pilihan terakhir', async () => {
    const s = await setup()
    const g = await s.submitted([0])
    await s.put(g.clientToken, [0, 1, 2])
    await s.submit(g.clientToken)
    expect(s.rows()).toHaveLength(1)
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.sentEmails).toHaveLength(1)
    expect(s.sentEmails[0]!.text).toContain('3 foto dipilih')
  })

  it('kirim ulang tanpa perubahan tidak memicu notifikasi baru', async () => {
    const s = await setup()
    const g = await s.submitted([0, 1])
    s.advance(2 * MIN)
    await s.notifier.tick()
    await s.submit(g.clientToken) // isi sama persis
    await s.put(g.clientToken, [1, 0]) // urutan beda, isi sama
    await s.submit(g.clientToken)
    expect(s.rows()).toHaveLength(1)
  })

  it('perubahan setelah terkirim menunggu jeda 15 menit sejak email terakhir', async () => {
    const s = await setup()
    const g = await s.submitted([0, 1])
    s.advance(2 * MIN)
    await s.notifier.tick()
    const sentAt = s.clock.t.getTime()
    await s.put(g.clientToken, [0, 1, 2])
    await s.submit(g.clientToken)
    expect(s.rows()).toHaveLength(2)
    expect(s.rows()[1]!.nextAttemptAt.getTime()).toBe(sentAt + 15 * MIN)
    s.advance(14 * MIN)
    expect(await s.notifier.tick()).toBe(0)
    s.advance(1 * MIN)
    expect(await s.notifier.tick()).toBe(1)
    expect(s.sentEmails).toHaveLength(2)
    expect(s.sentEmails[1]!.text).toContain('3 foto dipilih')
  })

  it('galat di notifikasi tidak menggagalkan klien: kirim tetap 200 dan pilihan tersimpan', async () => {
    const s = await setup()
    await s.setEmail('foto@cila.test')
    s.notifMem.store.getNotifyEmail = async () => {
      throw new Error('database mati')
    }
    const g = await s.make()
    await s.put(g.clientToken, [0, 2])
    const res = await s.submit(g.clientToken)
    expect(res.status).toBe(200)
    expect(selectionResult.parse(await res.json())).toMatchObject({ selected: [0, 2], changedSinceSubmit: false })
  })

  it('penghubung notifikasi yang melempar galat (lapisan rute) tetap tidak menggagalkan klien', async () => {
    const s = await setup({
      onSelectionSubmitted: async () => {
        throw new Error('penghubung rusak')
      },
    })
    const g = await s.make()
    await s.put(g.clientToken, [0, 1])
    const res = await s.submit(g.clientToken)
    expect(res.status).toBe(200)
    expect(selectionResult.parse(await res.json()).submittedAt).not.toBeNull()
  })

  it('judul galeri berisi baris baru tidak bisa menyisipkan header atau baris palsu di email', async () => {
    const s = await setup()
    await s.setEmail('foto@cila.test')
    const g = await s.make('Wedding\r\nBcc: palsu@jahat.test\n\nKlik: http://jahat.test')
    await s.put(g.clientToken, [0])
    await s.submit(g.clientToken)
    s.advance(2 * MIN)
    await s.notifier.tick()
    const mail = s.sentEmails[0]!
    expect(mail.subject).not.toMatch(/[\r\n]/)
    const titleLine = mail.text.split('\n').find((l) => l.startsWith('Klien sudah mengirim'))!
    expect(titleLine).toContain('Wedding Bcc: palsu@jahat.test Klik: http://jahat.test')
    expect(mail.text.split('\n').some((l) => l.startsWith('Bcc:') || l.startsWith('Klik:'))).toBe(false)
  })

  it('galeri ditutup: klien tidak bisa mengirim, jadi tidak ada notifikasi', async () => {
    const s = await setup()
    await s.setEmail('foto@cila.test')
    const g = await s.make()
    await s.put(g.clientToken, [0])
    await s.authed(s.A, 'PATCH', `/api/galleries/${g.id}/access`, { closed: true })
    expect((await s.submit(g.clientToken)).status).toBe(403)
    expect(s.rows()).toHaveLength(0)
  })
})

describe('pengiriman: keputusan saat pesan jatuh tempo', () => {
  it('galeri dihapus sebelum terkirim: dilewati, tidak ada email', async () => {
    const s = await setup()
    const g = await s.submitted()
    await s.authed(s.A, 'DELETE', `/api/galleries/${g.id}`)
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.sentEmails).toHaveLength(0)
    expect(s.rows()[0]).toMatchObject({ status: 'skipped', lastError: 'galeri sudah dihapus' })
  })

  it('dimatikan setelah masuk antrean: dilewati', async () => {
    const s = await setup()
    await s.submitted()
    await s.setEmail(null)
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.sentEmails).toHaveLength(0)
    expect(s.rows()[0]).toMatchObject({ status: 'skipped', lastError: 'notifikasi dimatikan' })
  })

  it('server belum punya pengirim email: ditandai skipped dengan alasan, bukan gagal diam-diam', async () => {
    const s = await setup({ emailSender: null })
    await s.submitted()
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.rows()[0]).toMatchObject({ status: 'skipped', lastError: 'email belum dikonfigurasi di server' })
  })

  it('email dikirim ke alamat terbaru, bukan yang berlaku saat masuk antrean', async () => {
    const s = await setup()
    await s.submitted()
    await s.setEmail('baru@cila.test')
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.sentEmails[0]!.to).toBe('baru@cila.test')
  })

  it('studio lain tidak ikut menerima: email hanya ke pemilik galeri', async () => {
    const s = await setup()
    await s.setEmail('b@lain.test', s.B)
    await s.submitted()
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.sentEmails.map((m) => m.to)).toEqual(['foto@cila.test'])
  })
})

describe('keandalan: percobaan ulang, kegagalan, dan pekerja yang mati', () => {
  const flaky = (plan: Array<'ok' | 'temp' | 'perm'>) => {
    const keys: string[] = []
    let i = 0
    const sender: EmailSender = {
      async send(e: Email) {
        keys.push(e.idempotencyKey ?? '')
        const step = plan[Math.min(i++, plan.length - 1)]
        if (step === 'temp') throw new Error('penyedia email menjawab 503')
        if (step === 'perm') throw new PermanentSendError('penyedia email menjawab 422')
      },
    }
    return { sender, keys, calls: () => i }
  }

  it('gagal sementara: dicoba lagi setelah 30 detik dengan kunci idempotensi yang sama (isi sama), lalu berhasil', async () => {
    const f = flaky(['temp', 'ok'])
    const s = await setup({ emailSender: f.sender })
    await s.submitted()
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.rows()[0]).toMatchObject({ status: 'pending', attempts: 1, lastError: 'penyedia email menjawab 503' })
    expect(s.rows()[0]!.nextAttemptAt.getTime()).toBe(s.clock.t.getTime() + 30_000)
    expect(await s.notifier.tick()).toBe(0)
    s.advance(30_000)
    expect(await s.notifier.tick()).toBe(1)
    expect(s.rows()[0]).toMatchObject({ status: 'sent', attempts: 2, lastError: null })
    expect(f.keys).toHaveLength(2)
    expect(f.keys[0]).toBe(f.keys[1])
  })

  it('gagal permanen: langsung menyerah tanpa mengulang', async () => {
    const f = flaky(['perm'])
    const s = await setup({ emailSender: f.sender })
    await s.submitted()
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.rows()[0]).toMatchObject({ status: 'failed', attempts: 1, lastError: 'penyedia email menjawab 422' })
    s.advance(24 * 60 * MIN)
    expect(await s.notifier.tick()).toBe(0)
    expect(f.calls()).toBe(1)
  })

  it('selalu gagal sementara: berhenti setelah 5 percobaan dengan jeda yang makin lama', async () => {
    const f = flaky(['temp'])
    const s = await setup({ emailSender: f.sender })
    await s.submitted()
    s.advance(2 * MIN)
    const gaps: number[] = []
    for (let i = 0; i < 5; i++) {
      await s.notifier.tick()
      const r = s.rows()[0]!
      if (r.status !== 'pending') break
      gaps.push(r.nextAttemptAt.getTime() - s.clock.t.getTime())
      s.advance(gaps.at(-1)!)
    }
    expect(gaps).toEqual([30_000, 2 * MIN, 10 * MIN, 60 * MIN])
    expect(s.rows()[0]).toMatchObject({ status: 'failed', attempts: 5 })
    expect(f.calls()).toBe(5)
    s.advance(24 * 60 * MIN)
    expect(await s.notifier.tick()).toBe(0)
  })

  it('pekerja mati di tengah jalan: pesan diambil lagi setelah sewa 5 menit habis, dan percobaannya terhitung', async () => {
    const s = await setup()
    await s.submitted()
    s.advance(2 * MIN)
    const claimed = await s.notifMem.store.claimDue(s.clock.t, 10, 5 * MIN) // pekerja mengambil lalu mati
    expect(claimed).toHaveLength(1)
    expect(s.rows()[0]).toMatchObject({ status: 'sending', attempts: 1 })
    expect(await s.notifier.tick()).toBe(0) // sewa masih berlaku: tidak diambil ganda
    s.advance(5 * MIN + 1000)
    expect(await s.notifier.tick()).toBe(1)
    expect(s.sentEmails).toHaveLength(1)
    expect(s.rows()[0]).toMatchObject({ status: 'sent', attempts: 2 })
  })

  it('galat tak terduga pada satu pesan tidak menghentikan pesan lain', async () => {
    const s = await setup()
    const g1 = await s.submitted([0])
    const g2 = await s.make()
    await s.put(g2.clientToken, [1])
    await s.submit(g2.clientToken)
    expect(s.rows()).toHaveLength(2)
    const real = s.notifMem.store.markSent
    let first = true
    s.notifMem.store.markSent = async (id, now) => {
      if (first) {
        first = false
        throw new Error('database putus sesaat')
      }
      return real(id, now)
    }
    s.advance(2 * MIN)
    expect(await s.notifier.tick()).toBe(2)
    expect(s.rows().map((r) => r.status).sort()).toEqual(['sending', 'sent'])
    void g1
  })

  it('email terkirim tapi mencatat "terkirim" gagal: BUKAN dianggap gagal kirim, tidak dijadwalkan ulang dengan backoff', async () => {
    const s = await setup()
    await s.submitted()
    s.notifMem.store.markSent = async () => {
      throw new Error('database putus sesaat')
    }
    s.advance(2 * MIN)
    await s.notifier.tick()
    expect(s.sentEmails).toHaveLength(1)
    expect(s.rows()[0]).toMatchObject({ status: 'sending', attempts: 1, lastError: null })
    // Setelah sewa habis diambil lagi; kunci idempotensi sama sehingga penyedia bisa membuang duplikatnya.
    s.advance(5 * MIN + 1000)
    await s.notifier.tick()
    expect(s.sentEmails).toHaveLength(2)
    expect(s.sentEmails[1]!.idempotencyKey).toBe(s.sentEmails[0]!.idempotencyKey)
  })
})

describe('cleanLine', () => {
  it('membuang baris baru dan karakter kontrol, merapikan spasi, dan membatasi panjang', () => {
    expect(cleanLine('Judul\r\nFrom: palsu@x.test\u0000\u202e', 100)).not.toMatch(/[\r\n\u0000]/)
    expect(cleanLine('  a \n\n  b\t c ', 100)).toBe('a b c')
    expect(cleanLine('x'.repeat(500), 100)).toHaveLength(100)
  })
})
