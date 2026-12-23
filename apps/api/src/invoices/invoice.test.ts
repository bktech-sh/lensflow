import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, galleryCreated, ownerInvoiceResponse, paymentLocked, publicInvoice, statusOf } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import { makeTestApp, post } from '../auth/testing.js'
import type { UserRecord } from '../auth/store.js'
import { API_KEY, fakeDrive, folderLinkFor } from '../galleries/test-helpers.js'

const PASSWORD = 'kata-sandi-benar-123'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const account = (n: number): UserRecord => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, email: `s${n}@studio.test`, name: 'X', passwordHash: hash,
  googleSub: null, studioId: `00000000-0000-4000-8000-0000000000a${n}`, studioName: `Studio ${n}`,
})

async function setup() {
  const t = makeTestApp({ driveApiKey: API_KEY, users: [account(1), account(2)], driveFetch: fakeDrive({ f0: { name: 'IMG_000.jpg' } }).fetchFn })
  const login = async (n: number) => ({
    Authorization: `Bearer ${authSession.parse(await (await post(t.app, '/api/auth/login', { email: `s${n}@studio.test`, password: PASSWORD })).json()).accessToken}`,
  })
  const [auth, other] = [await login(1), await login(2)]
  const json = { 'Content-Type': 'application/json' }
  const created = galleryCreated.parse(
    await (await t.app.request('/api/galleries', { method: 'POST', headers: { ...auth, ...json }, body: JSON.stringify({ title: 'Wedding', folderLink: folderLinkFor(['f0']) }) })).json()
  )
  await t.processor.idle()
  const base = { items: [{ label: 'Paket Wedding', amount: 2_000_000 }, { label: 'Cetak', amount: 500_000 }], paid: 0, dueDate: '2027-01-10', note: '', lockUntil: 'none' }
  const save = (patch: object = {}, headers = auth) =>
    t.app.request(`/api/invoices/${created.id}`, { method: 'PUT', headers: { ...headers, ...json }, body: JSON.stringify({ ...base, ...patch }) })
  const invoice = async (patch: object = {}) => ownerInvoiceResponse.parse(await (await save(patch)).json()).invoice!
  const gallery = () => t.app.request(`/api/s/${created.clientToken}`)
  const image = () => t.app.request(`/api/s/${created.clientToken}/img/0/thumb`)
  return { ...t, auth, other, json, created, save, invoice, gallery, image }
}

describe('aturan bayar', () => {
  it('status dan gerbang', () => {
    expect([statusOf(100, 0), statusOf(100, 40), statusOf(100, 100), statusOf(0, 0)]).toEqual(['unpaid', 'dp', 'paid', 'paid'])
    expect([paymentLocked('none', 100, 0), paymentLocked('dp', 100, 0), paymentLocked('dp', 100, 1), paymentLocked('paid', 100, 99), paymentLocked('paid', 100, 100)]).toEqual([false, true, false, true, false])
  })
})

describe('invoice', () => {
  it('dibuat dari galeri, dihitung totalnya, dan bisa dibuka lewat link tanpa login', async () => {
    const s = await setup()
    const v = await s.invoice({ paid: 1_000_000 })
    expect(v).toMatchObject({ number: 'INV-2026-001', total: 2_500_000, status: 'dp', locked: false })

    const res = await s.app.request(`/api/i/${v.token}`)
    expect(res.headers.get('X-Robots-Tag')).toContain('noindex')
    const pub = publicInvoice.parse(await res.json())
    expect(pub).toMatchObject({ title: 'Wedding', studio: 'Studio', total: 2_500_000, paid: 1_000_000, gallery: s.created.clientToken })
  })

  it.each([
    ['dp', 0, 402],
    ['dp', 1, 200],
    ['paid', 1_000_000, 402],
    ['paid', 2_500_000, 200],
  ])('syarat buka %s dengan bayar %i menjawab %i, termasuk untuk gambar', async (lockUntil, paid, status) => {
    const s = await setup()
    const v = await s.invoice({ lockUntil, paid })
    const res = await s.gallery()
    expect(res.status).toBe(status)
    expect((await s.image()).status).toBe(status)
    if (status === 402) expect(await res.json()).toEqual({ error: 'menunggu pembayaran', payment: v.token })
  })

  it('galeri yang ditutup fotografer tetap tertutup walau lunas, dan invoice tidak memberi jalan masuk', async () => {
    const s = await setup()
    const v = await s.invoice({ lockUntil: 'paid', paid: 2_500_000 })
    await s.app.request(`/api/galleries/${s.created.id}/access`, { method: 'PATCH', headers: { ...s.auth, ...s.json }, body: JSON.stringify({ closed: true }) })
    expect((await s.gallery()).status).toBe(403)
    expect(publicInvoice.parse(await (await s.app.request(`/api/i/${v.token}`)).json()).gallery).toBeNull()
  })

  it('pratinjau link untuk WhatsApp: nomor, studio, judul; tanpa nominal', async () => {
    const s = await setup()
    const v = await s.invoice()
    const html = await (await s.app.request(`/api/i/${v.token}/og`)).text()
    expect(html).toContain('Invoice INV-2026-001 · Studio')
    expect(html).toContain('Wedding. Rincian tagihan')
    expect(html).toContain('/og-invoice.png')
    expect(html).toContain(`/i/${v.token}`)
    expect(html).not.toMatch(/2\.500\.000|2500000/)
    expect(await (await s.app.request(`/api/i/${'z'.repeat(32)}/og`)).text()).toContain('Memora: invoice')
  })

  it('studio lain tidak bisa membaca, mengubah, atau menghapus', async () => {
    const s = await setup()
    await s.invoice()
    expect((await s.app.request(`/api/invoices/${s.created.id}`, { headers: s.other })).status).toBe(404)
    expect((await s.save({ paid: 2_500_000 }, s.other)).status).toBe(404)
    expect((await s.app.request(`/api/invoices/${s.created.id}`, { method: 'DELETE', headers: s.other })).status).toBe(404)
    expect((await s.app.request(`/api/invoices/${s.created.id}`)).status).toBe(401)
  })

  it('menolak isian ngawur, token salah, dan menghapus invoice membuka galeri lagi', async () => {
    const s = await setup()
    for (const bad of [{ items: [] }, { paid: -1 }, { items: [{ label: '', amount: 1 }] }, { items: [{ label: 'x', amount: 1.5 }] }, { dueDate: 'besok' }, { lockUntil: 'x' }])
      expect((await s.save(bad)).status).toBe(400)
    expect((await s.app.request(`/api/i/${'z'.repeat(32)}`)).status).toBe(404)

    await s.invoice({ lockUntil: 'dp' })
    expect((await s.gallery()).status).toBe(402)
    expect((await s.app.request(`/api/invoices/${s.created.id}`, { method: 'DELETE', headers: s.auth })).status).toBe(204)
    expect((await s.gallery()).status).toBe(200)
  })

  it('info pembayaran dan QRIS tampil di invoice; hapus logo tidak menghapus QRIS', async () => {
    const s = await setup()
    const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
    const accounts = [{ bank: 'BCA', number: '1234567890', holder: 'Studio' }, { bank: 'GoPay', number: '081200000000', holder: '' }]
    const bad = await s.app.request('/api/studio/payment', { method: 'PUT', headers: { ...s.auth, ...s.json }, body: JSON.stringify({ accounts: Array(6).fill(accounts[0]) }) })
    expect(bad.status).toBe(400)
    await s.app.request('/api/studio/payment', { method: 'PUT', headers: { ...s.auth, ...s.json }, body: JSON.stringify({ accounts }) })
    await s.app.request('/api/studio/qris', { method: 'PUT', headers: { ...s.auth, 'Content-Type': 'image/png' }, body: PNG })
    await s.app.request('/api/studio/logo', { method: 'DELETE', headers: s.auth })
    const v = await s.invoice()
    const pub = publicInvoice.parse(await (await s.app.request(`/api/i/${v.token}`)).json())
    expect(pub.payment.accounts).toEqual(accounts)
    expect(pub.payment.qris).not.toBeNull()
    expect((await s.app.request(`/api/i/${v.token}/qris`)).status).toBe(200)
  })
})
