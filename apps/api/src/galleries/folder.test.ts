// Galeri dari link folder publik: server membaca Drive dengan API key, tanpa token Google fotografer.
import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, folderPreview, galleryCreated, galleryDetail, studioUsage } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import { makeTestApp, post } from '../auth/testing.js'
import { API_KEY, fakeDrive, GOOGLE_TOKEN, type FileSpec } from './test-helpers.js'

const PASSWORD = 'kata-sandi-benar-123'
const STUDIO = '22222222-2222-4222-8222-222222222222'
const FOLDER_ID = 'folder-publik-0123456789'
const LINK = `https://drive.google.com/drive/folders/${FOLDER_ID}?usp=sharing`
const FOLDER = 'application/vnd.google-apps.folder'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const TREE: Record<string, FileSpec> = {
  [FOLDER_ID]: { mime: FOLDER, name: 'Wedding Sari' },
  f1: { parent: FOLDER_ID, name: 'IMG_001.jpg' },
  raw: { parent: FOLDER_ID, name: 'IMG_001.ARW', mime: 'image/x-sony-arw' },
  sub: { parent: FOLDER_ID, mime: FOLDER, name: 'Edit' },
  f2: { parent: 'sub', name: 'IMG_002.jpg' },
}

async function setup(files: Record<string, FileSpec> = TREE, driveApiKey: string | null = API_KEY) {
  const drive = fakeDrive(files)
  const t = makeTestApp({
    users: [{ id: '11111111-1111-4111-8111-111111111111', email: 'a@studio.test', name: 'A', passwordHash: hash, googleSub: null, studioId: STUDIO, studioName: 'Studio A' }],
    driveFetch: drive.fetchFn,
    driveApiKey,
  })
  const token = authSession.parse(await (await post(t.app, '/api/auth/login', { email: 'a@studio.test', password: PASSWORD })).json()).accessToken
  const req = (method: string, path: string, body?: unknown, auth: string | null = token) =>
    t.app.request(path, {
      method,
      headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const preview = (folderLink: string) => req('POST', '/api/galleries/folder-preview', { folderLink })
  const create = (over: Record<string, unknown> = {}) => req('POST', '/api/galleries', { title: 'Wedding Sari', folderLink: LINK, ...over })
  const detail = async (id: string) => galleryDetail.parse(await (await req('GET', `/api/galleries/${id}`)).json())
  return { ...t, drive, req, preview, create, detail }
}

describe('POST /api/galleries/folder-preview', () => {
  it('menghitung foto, termasuk di subfolder, dan jenis yang dilewati', async () => {
    const s = await setup()
    const res = await s.preview(LINK)
    expect(res.status).toBe(200)
    expect(folderPreview.parse(await res.json())).toEqual({ name: 'Wedding Sari', photos: 2, folders: 1, files: 3, tooDeep: 0, skipped: { ARW: 1 }, overLimit: false })
  })

  it('memakai API key di header, tidak di alamat, dan tidak membocorkannya ke jawaban', async () => {
    const s = await setup()
    const text = await (await s.preview(LINK)).text()
    expect(text).not.toContain(API_KEY)
    expect(s.drive.calls.length).toBeGreaterThan(0)
    for (const c of s.drive.calls) {
      expect(c.url).not.toContain(API_KEY)
      expect(c.apiKey).toBe(API_KEY)
    }
  })

  it('meneruskan resourcekey folder', async () => {
    const s = await setup()
    await s.preview(`${LINK}&resourcekey=0-kunci`)
    expect(s.drive.calls[0]?.resourceKeys).toBe(`${FOLDER_ID}/0-kunci`)
  })

  it('menolak link yang bukan folder Drive tanpa memanggil Google', async () => {
    const s = await setup()
    expect((await s.preview('https://evil.example/drive/folders/abc')).status).toBe(400)
    expect(s.drive.calls).toHaveLength(0)
  })

  it('folder yang tidak dibagikan publik dijawab dengan petunjuk', async () => {
    const s = await setup()
    const res = await s.preview('https://drive.google.com/drive/folders/folder-privat-0123456789')
    expect(res.status).toBe(422)
    expect(((await res.json()) as { error: string }).error).toContain('Siapa saja yang memiliki link')
  })

  it('berhenti pada folder yang butuh terlalu banyak permintaan', async () => {
    const many: Record<string, FileSpec> = { [FOLDER_ID]: { mime: FOLDER } }
    for (let i = 0; i < 150; i++) many[`d${i}`] = { parent: FOLDER_ID, mime: FOLDER }
    const s = await setup(many)
    expect((await s.preview(LINK)).status).toBe(422)
    expect(s.drive.calls.length).toBeLessThanOrEqual(101)
  })

  it('dibatasi lajunya per studio', async () => {
    const s = await setup()
    for (let i = 0; i < 30; i++) expect((await s.preview(LINK)).status).toBe(200)
    expect((await s.preview(LINK)).status).toBe(429)
  })

  it('butuh login', async () => {
    const s = await setup()
    expect((await s.req('POST', '/api/galleries/folder-preview', { folderLink: LINK }, null)).status).toBe(401)
  })

  it('mati bila server tidak punya API key', async () => {
    const s = await setup(TREE, null)
    expect((await s.preview(LINK)).status).toBe(503)
    expect((await s.create()).status).toBe(503)
    expect(studioUsage.parse(await (await s.req('GET', '/api/galleries/usage')).json()).folderLinkEnabled).toBe(false)
  })
})

describe('POST /api/galleries dengan link folder', () => {
  it('membuat galeri dan menyimpan preview tanpa token Google', async () => {
    const s = await setup()
    const res = await s.create()
    expect(res.status).toBe(201)
    const { id } = galleryCreated.parse(await res.json())
    await s.processor.idle()
    const d = await s.detail(id)
    expect(d.status).toBe('ready')
    expect(d.source).toBe('link')
    expect(d.photos.map((p) => p.name).sort()).toEqual(['IMG_001.jpg', 'IMG_002.jpg'])
    for (const c of s.drive.calls) expect(c.auth).toBeNull()
    // API key hanya ke googleapis.com, tidak ke host gambar.
    for (const c of s.drive.calls.filter((c) => new URL(c.url).hostname !== 'www.googleapis.com')) expect(c.apiKey).toBeNull()
  })

  it('mengabaikan ID file kiriman browser: isi galeri selalu dari folder', async () => {
    const s = await setup({ ...TREE, asing: { name: 'bukan-isi-folder.jpg' } })
    const { id } = galleryCreated.parse(await (await s.create({ driveFileIds: ['asing'] })).json())
    await s.processor.idle()
    expect((await s.detail(id)).photos.map((p) => p.name)).not.toContain('bukan-isi-folder.jpg')
  })

  it('menolak folder tanpa foto', async () => {
    const s = await setup({ [FOLDER_ID]: { mime: FOLDER } })
    expect((await s.create()).status).toBe(422)
  })

  it('tetap terkena kuota paket', async () => {
    const s = await setup()
    for (let i = 0; i < 3; i++) {
      expect((await s.create()).status).toBe(201)
      await s.processor.idle()
    }
    expect((await s.create()).status).toBe(403)
  })

  it('bisa mencoba ulang foto gagal tanpa token', async () => {
    const files: Record<string, FileSpec> = { ...TREE, f2: { parent: 'sub', name: 'IMG_002.jpg', thumb: 'fail' } }
    const s = await setup(files)
    const { id } = galleryCreated.parse(await (await s.create()).json())
    await s.processor.idle()
    expect((await s.detail(id)).progress.failed).toBe(1)
    delete files.f2!.thumb
    expect((await s.req('POST', `/api/galleries/${id}/retry`, {})).status).toBe(202)
    await s.processor.idle()
    expect((await s.detail(id)).progress).toEqual({ total: 2, ready: 2, failed: 0 })
  })

  it('galeri dari Picker tetap butuh token saat dicoba ulang', async () => {
    const s = await setup({ f1: { thumb: 'fail' } })
    const res = await s.req('POST', '/api/galleries', { title: 'Picker', driveFileIds: ['f1'], driveAccessToken: GOOGLE_TOKEN })
    const { id } = galleryCreated.parse(await res.json())
    await s.processor.idle()
    expect((await s.detail(id)).source).toBe('picker')
    expect((await s.req('POST', `/api/galleries/${id}/retry`, {})).status).toBe(400)
  })
})
