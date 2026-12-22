import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { S3Client } from '@aws-sdk/client-s3'
import { afterAll, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createStorage, galleryPrefix, imageKey, localStorage, memoryStorage, s3Storage } from './index.js'

const dirs: string[] = []
afterAll(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))))

describe('localStorage', () => {
  it('menyimpan dan membaca kembali; kunci yang tidak ada menjadi null', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lf-'))
    dirs.push(dir)
    const s = localStorage(dir)
    await s.put('galleries/g1/0.jpg', Buffer.from('halo'), 'image/jpeg')
    expect((await s.get('galleries/g1/0.jpg'))?.toString()).toBe('halo')
    expect(await s.get('galleries/g1/9.jpg')).toBeNull()
  })

  it('menolak kunci yang mencoba keluar dari folder data', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lf-'))
    dirs.push(dir)
    const s = localStorage(dir)
    await expect(s.put('../kabur.txt', Buffer.from('x'), 'text/plain')).rejects.toThrow(/tidak valid/)
    await expect(s.get('../../etc/passwd')).rejects.toThrow(/tidak valid/)
    expect(await readdir(path.dirname(dir)).then((l) => l.includes('kabur.txt'))).toBe(false)
  })
})

describe('s3Storage', () => {
  const fake = (handler: (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => unknown) =>
    ({ send: async (c: never) => handler(c) }) as unknown as S3Client
  const cfg = { bucket: 'b', endpoint: 'https://x', accessKeyId: 'k', secretAccessKey: 's' }

  it('put mengirim bucket, kunci, dan content-type', async () => {
    const seen: Array<Record<string, unknown>> = []
    const s = s3Storage(cfg, fake((c) => (seen.push({ cmd: c.constructor.name, ...c.input }), {})))
    await s.put('k1', Buffer.from('x'), 'image/png')
    expect(seen[0]).toMatchObject({ cmd: 'PutObjectCommand', Bucket: 'b', Key: 'k1', ContentType: 'image/png' })
  })

  it('get mengembalikan null untuk NoSuchKey dan melempar error lain', async () => {
    const missing = s3Storage(cfg, fake(() => Promise.reject(Object.assign(new Error('x'), { name: 'NoSuchKey' }))))
    expect(await missing.get('k')).toBeNull()
    const broken = s3Storage(cfg, fake(() => Promise.reject(Object.assign(new Error('x'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }))))
    await expect(broken.get('k')).rejects.toThrow()
  })

  it('check memeriksa bucket', async () => {
    const seen: string[] = []
    await s3Storage(cfg, fake((c) => (seen.push(c.constructor.name), {}))).check()
    expect(seen).toEqual(['HeadBucketCommand'])
  })
})

it('imageKey stabil', () => {
  expect(imageKey('g', 3, 'full')).toBe('galleries/g/3.jpg')
  expect(imageKey('g', 3, 'thumb')).toBe('galleries/g/3_t.jpg')
})

const UNSAFE = ['', '/', 'galleries', '/galleries/x/', '../x/', 'galleries/../x/', 'galleries/./x/']

describe('deletePrefix', () => {
  it('lokal: menghapus hanya folder itu, tidak menyentuh folder yang awalnya mirip, dan menghitung berkas', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lf-'))
    dirs.push(dir)
    const s = localStorage(dir)
    await s.put('galleries/g1/0.jpg', Buffer.from('a'), 'image/jpeg')
    await s.put('galleries/g1/0_t.jpg', Buffer.from('b'), 'image/jpeg')
    await s.put('galleries/g10/0.jpg', Buffer.from('tetangga'), 'image/jpeg')
    expect(await s.deletePrefix(galleryPrefix('g1'))).toBe(2)
    expect(await s.get('galleries/g1/0.jpg')).toBeNull()
    expect((await s.get('galleries/g10/0.jpg'))?.toString()).toBe('tetangga')
    expect(await s.deletePrefix(galleryPrefix('g1'))).toBe(0) // sudah hilang: bukan error
  })

  it.each(UNSAFE)('menolak prefix tidak aman %j (lokal, memori, S3) tanpa menghapus apa pun', async (prefix) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lf-'))
    dirs.push(dir)
    const local = localStorage(dir)
    await local.put('galleries/g1/0.jpg', Buffer.from('a'), 'image/jpeg')
    await expect(local.deletePrefix(prefix)).rejects.toThrow(/tidak valid/)
    expect((await local.get('galleries/g1/0.jpg'))?.toString()).toBe('a')

    const mem = memoryStorage()
    await mem.put('galleries/g1/0.jpg', Buffer.from('a'), 'image/jpeg')
    await expect(mem.deletePrefix(prefix)).rejects.toThrow(/tidak valid/)
    expect(mem.objects.size).toBe(1)

    const sent: string[] = []
    const r2 = s3Storage({ bucket: 'b', endpoint: 'https://x', accessKeyId: 'k', secretAccessKey: 's' }, { send: async (c: never) => (sent.push((c as { constructor: { name: string } }).constructor.name), {}) } as unknown as S3Client)
    await expect(r2.deletePrefix(prefix)).rejects.toThrow(/tidak valid/)
    expect(sent).toEqual([])
  })

  it('memori: hanya kunci dengan prefix persis', async () => {
    const m = memoryStorage()
    for (const k of ['galleries/g1/0.jpg', 'galleries/g1/1.jpg', 'galleries/g10/0.jpg', 'galleries/g2/0.jpg']) await m.put(k, Buffer.from('x'), 'image/jpeg')
    expect(await m.deletePrefix('galleries/g1/')).toBe(2)
    expect([...m.objects.keys()].sort()).toEqual(['galleries/g10/0.jpg', 'galleries/g2/0.jpg'])
  })

  describe('S3', () => {
    const cfg = { bucket: 'b', endpoint: 'https://x', accessKeyId: 'k', secretAccessKey: 's' }
    type Cmd = { constructor: { name: string }; input: Record<string, unknown> }
    const fake = (handler: (c: Cmd) => unknown) => ({ send: async (c: never) => handler(c as Cmd) }) as unknown as S3Client

    it('membaca semua halaman daftar lalu menghapus per halaman, dan melaporkan jumlahnya', async () => {
      const pages: Record<string, { keys: string[]; next?: string }> = {
        first: { keys: ['galleries/g1/0.jpg', 'galleries/g1/0_t.jpg'], next: 'p2' },
        p2: { keys: ['galleries/g1/1.jpg'] },
      }
      const log: Array<Record<string, unknown>> = []
      const s = s3Storage(
        cfg,
        fake((c) => {
          log.push({ cmd: c.constructor.name, ...c.input })
          if (c.constructor.name === 'ListObjectsV2Command') {
            const page = pages[(c.input.ContinuationToken as string | undefined) ?? 'first']!
            return { Contents: page.keys.map((Key) => ({ Key })), IsTruncated: !!page.next, NextContinuationToken: page.next }
          }
          return {}
        })
      )
      expect(await s.deletePrefix('galleries/g1/')).toBe(3)
      const lists = log.filter((l) => l.cmd === 'ListObjectsV2Command')
      expect(lists.map((l) => l.Prefix)).toEqual(['galleries/g1/', 'galleries/g1/'])
      const dels = log.filter((l) => l.cmd === 'DeleteObjectsCommand')
      expect(dels).toHaveLength(2)
      expect((dels[0]!.Delete as { Objects: unknown[] }).Objects).toHaveLength(2)
    })

    it('tidak mengirim hapus untuk kunci di luar prefix walau S3 mengembalikannya', async () => {
      const deleted: string[] = []
      const s = s3Storage(
        cfg,
        fake((c) => {
          if (c.constructor.name === 'ListObjectsV2Command') return { Contents: [{ Key: 'galleries/g1/0.jpg' }, { Key: 'galleries/g10/0.jpg' }] }
          for (const o of (c.input.Delete as { Objects: Array<{ Key: string }> }).Objects) deleted.push(o.Key)
          return {}
        })
      )
      await s.deletePrefix('galleries/g1/')
      expect(deleted).toEqual(['galleries/g1/0.jpg'])
    })

    it('melempar error bila S3 melaporkan objek yang gagal dihapus, dan bila daftar gagal', async () => {
      const partial = s3Storage(cfg, fake((c) => (c.constructor.name === 'ListObjectsV2Command' ? { Contents: [{ Key: 'galleries/g1/0.jpg' }] } : { Errors: [{ Key: 'galleries/g1/0.jpg', Code: 'AccessDenied' }] })))
      await expect(partial.deletePrefix('galleries/g1/')).rejects.toThrow(/gagal menghapus 1 objek/)
      const down = s3Storage(cfg, fake(() => Promise.reject(new Error('jaringan putus'))))
      await expect(down.deletePrefix('galleries/g1/')).rejects.toThrow()
    })

    it('prefix kosong di S3 tidak mengirim perintah hapus', async () => {
      const cmds: string[] = []
      const s = s3Storage(cfg, fake((c) => (cmds.push(c.constructor.name), { Contents: [] })))
      expect(await s.deletePrefix('galleries/g1/')).toBe(0)
      expect(cmds).toEqual(['ListObjectsV2Command'])
    })
  })
})

describe('createStorage dengan S3_*', () => {
  /** Server HTTP lokal yang menyimpan permintaan, supaya terlihat ke mana dan dengan region apa klien menandatangani. */
  async function withServer(run: (url: string, seen: Array<{ method?: string; url?: string; auth?: string }>) => Promise<void>) {
    const seen: Array<{ method?: string; url?: string; auth?: string }> = []
    const server = createServer((req, res) => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization })
      res.statusCode = 200
      res.end()
    })
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
    try {
      // Nama host (bukan IP): SDK hanya memakai path-style untuk IP, jadi ini yang membuktikan forcePathStyle.
      await run(`http://localhost:${(server.address() as AddressInfo).port}`, seen)
    } finally {
      await new Promise((ok) => server.close(ok))
    }
  }
  const creds = { S3_BUCKET: 'bucket-uji', S3_ACCESS_KEY_ID: 'kunci', S3_SECRET_ACCESS_KEY: 'rahasia' }

  it('memakai endpoint, bucket (path-style), dan region yang diberikan', async () => {
    await withServer(async (url, seen) => {
      const s = createStorage({ DATA_DIR: './data', S3_ENDPOINT: url, S3_REGION: 'ap-southeast-1', ...creds })
      expect(s.describe).toBe('S3 bucket "bucket-uji"')
      await s.check()
      expect(seen).toHaveLength(1)
      expect(seen[0]!.method).toBe('HEAD')
      expect(seen[0]!.url).toBe('/bucket-uji/')
      expect(seen[0]!.auth).toContain('/ap-southeast-1/s3/aws4_request')
      expect(seen[0]!.auth).toContain('Credential=kunci/')
    })
  })

  it('region bawaan "auto" bila tidak diisi (cocok untuk R2)', async () => {
    await withServer(async (url, seen) => {
      await createStorage({ DATA_DIR: './data', S3_ENDPOINT: url, ...creds }).check()
      expect(seen[0]!.auth).toContain('/auto/s3/aws4_request')
    })
  })

  it('tanpa S3_*, pakai folder lokal; kurang satu variabel juga tidak memakai S3', () => {
    expect(createStorage({ DATA_DIR: './data' }).describe).toContain('folder lokal')
    expect(createStorage({ DATA_DIR: './data', S3_BUCKET: 'b' }).describe).toContain('folder lokal')
  })
})
