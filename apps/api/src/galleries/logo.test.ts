import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, clientGalleryView, galleryCreated, MAX_LOGO_BYTES, studioLogo } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import type { UserRecord } from '../auth/store.js'
import { makeTestApp, post } from '../auth/testing.js'
import { API_KEY, fakeDrive, folderLinkFor, PNG_1X1 } from './test-helpers.js'

const PASSWORD = 'kata-sandi-benar-123'
const STUDIO = '22222222-2222-4222-8222-222222222222'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const owner = (): UserRecord => ({
  id: '11111111-1111-4111-8111-111111111111', email: 'a@studio.test', name: 'A', passwordHash: hash,
  googleSub: null, studioId: STUDIO, studioName: 'Studio Cila',
})

async function setup() {
  const t = makeTestApp({ driveApiKey: API_KEY, users: [owner()], driveFetch: fakeDrive({ f0: { name: 'IMG_000.jpg' } }).fetchFn })
  const token = authSession.parse(await (await post(t.app, '/api/auth/login', { email: 'a@studio.test', password: PASSWORD })).json()).accessToken
  const auth = { Authorization: `Bearer ${token}` }
  const created = galleryCreated.parse(
    await (
      await t.app.request('/api/galleries', {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Wedding', folderLink: folderLinkFor(['f0']) }),
      })
    ).json()
  )
  await t.processor.idle()
  const upload = (body: Buffer) => t.app.request('/api/studio/logo', { method: 'PUT', headers: { ...auth, 'Content-Type': 'image/png' }, body: new Uint8Array(body) })
  const view = async () => clientGalleryView.parse(await (await t.app.request(`/api/s/${created.clientToken}`)).json())
  const clientLogo = () => t.app.request(`/api/s/${created.clientToken}/logo`)
  return { ...t, auth, upload, view, clientLogo }
}

describe('logo studio', () => {
  it('tanpa login ditolak', async () => {
    const s = await setup()
    expect((await s.app.request('/api/studio')).status).toBe(401)
    expect((await s.app.request('/api/studio/logo', { method: 'PUT', body: new Uint8Array(PNG_1X1) })).status).toBe(401)
  })

  it('unggah, tampil ke klien, lalu hapus', async () => {
    const s = await setup()
    expect((await s.view()).logo).toBeNull()
    expect((await s.clientLogo()).status).toBe(404)

    const saved = studioLogo.parse(await (await s.upload(PNG_1X1)).json())
    expect(saved.version).toEqual(expect.any(String))
    expect((await s.view()).logo).toBe(saved.version)
    const img = await s.clientLogo()
    expect(img.status).toBe(200)
    expect(img.headers.get('Content-Type')).toBe('image/png')

    await s.app.request('/api/studio/logo', { method: 'DELETE', headers: s.auth })
    expect((await s.view()).logo).toBeNull()
    expect((await s.clientLogo()).status).toBe(404)
  })

  it('menolak SVG dan berkas terlalu besar', async () => {
    const s = await setup()
    expect((await s.upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).status).toBe(400)
    expect((await s.upload(Buffer.concat([PNG_1X1, Buffer.alloc(MAX_LOGO_BYTES)]))).status).toBe(413)
    expect((await s.view()).logo).toBeNull()
  })
})

describe('warna tema studio', () => {
  const put = (s: Awaited<ReturnType<typeof setup>>, color: unknown) =>
    s.app.request('/api/studio/color', { method: 'PUT', headers: { ...s.auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ color }) })

  it('tersimpan, ikut di galeri klien, dan bisa dikembalikan ke bawaan', async () => {
    const s = await setup()
    expect((await s.view()).color).toBeNull()

    expect(studioLogo.parse(await (await put(s, '#1D4ED8')).json()).color).toBe('#1d4ed8')
    expect((await s.view()).color).toBe('#1d4ed8')

    await put(s, null)
    expect((await s.view()).color).toBeNull()
  })

  it('menolak selain kode #rrggbb dan permintaan tanpa login', async () => {
    const s = await setup()
    for (const bad of ['biru', '#fff', 'red;}body{display:none', 7]) expect((await put(s, bad)).status).toBe(400)
    expect((await s.app.request('/api/studio/color', { method: 'PUT', body: '{"color":null}' })).status).toBe(401)
    expect((await s.view()).color).toBeNull()
  })
})
