import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureSession, logout } from '@/features/auth/session'
import { useAuthStore } from '@/stores/auth-store'
import { api, ApiError, apiBlob } from './api'
import { cancelRefresh, RACE_RETRY_MS, refreshSession } from './refresh'

const USER = { id: 'u1', email: 'a@b.co', name: 'A', studioId: 's1', studioName: 'S', hasPassword: true }
const session = (accessToken: string) => new Response(JSON.stringify({ accessToken, user: USER }), { status: 200 })
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status })

/** Buang awalan alamat (VITE_API_URL dari .env.local ikut termuat saat tes) supaya tes tidak bergantung pada lingkungan. */
const pathOf = (url: unknown) => String(url).replace(/^https?:\/\/[^/]+/, '')

interface Call {
  path: string
  method: string
  auth: string | null
}

/** fetch palsu: `handler` menjawab tiap permintaan; semua panggilan dicatat berurutan. */
function fakeFetch(handler: (call: Call, n: number) => Response | Promise<Response>) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      const call = { path: pathOf(url), method: init?.method ?? 'GET', auth: headers.Authorization ?? null }
      calls.push(call)
      return handler(call, calls.length)
    })
  )
  return calls
}
const refreshCalls = (calls: Call[]) => calls.filter((c) => c.path === '/api/auth/refresh')
const signIn = (token: string) => useAuthStore.getState().setSession({ accessToken: token, user: USER })

beforeEach(() => {
  cancelRefresh()
  useAuthStore.getState().clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('perpanjangan sesi diam-diam', () => {
  it('401 lalu refresh berhasil: permintaan diulang dengan token baru dan hasilnya dikembalikan', async () => {
    signIn('T1')
    const calls = fakeFetch((c) => {
      if (c.path === '/api/auth/refresh') return session('T2')
      return c.auth === 'Bearer T2' ? json(200, { ok: 1 }) : json(401, { error: 'kedaluwarsa' })
    })
    await expect(api('/api/galleries')).resolves.toEqual({ ok: 1 })
    expect(calls.map((c) => `${c.path}|${c.auth}`)).toEqual(['/api/galleries|Bearer T1', '/api/auth/refresh|null', '/api/galleries|Bearer T2'])
    expect(useAuthStore.getState().accessToken).toBe('T2')
  })

  it('banyak permintaan 401 bersamaan memakai SATU refresh, lalu semuanya diulang', async () => {
    signIn('T1')
    const calls = fakeFetch(async (c) => {
      if (c.path === '/api/auth/refresh') {
        await new Promise((r) => setTimeout(r, 20))
        return session('T2')
      }
      return c.auth === 'Bearer T2' ? json(200, { path: c.path }) : json(401)
    })
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => api(`/api/x/${i}`)))
    expect(results).toHaveLength(6)
    expect(refreshCalls(calls)).toHaveLength(1)
    expect(calls.filter((c) => c.auth === 'Bearer T2')).toHaveLength(6)
  })

  it('401 yang datang terlambat, sesudah token sudah diganti permintaan lain, tidak memicu refresh kedua', async () => {
    signIn('T1')
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const calls = fakeFetch(async (c) => {
      if (c.path === '/api/auth/refresh') return session('T2')
      if (c.auth === 'Bearer T2') return json(200, { ok: 1 })
      if (c.path === '/api/lambat') await gate // jawaban 401 tertahan sampai refresh selesai
      return json(401)
    })
    const lambat = api('/api/lambat')
    await api('/api/cepat') // 401 -> refresh -> token T2
    expect(useAuthStore.getState().accessToken).toBe('T2')
    release()
    await expect(lambat).resolves.toEqual({ ok: 1 })
    expect(refreshCalls(calls)).toHaveLength(1)
  })

  it('sesi yang sama bisa diperpanjang berulang kali: refresh kedua berjalan sesudah yang pertama selesai', async () => {
    signIn('T1')
    let valid = 'T2' // T1 sudah kedaluwarsa; hanya token yang sedang berlaku diterima
    const calls = fakeFetch((c) => (c.path === '/api/auth/refresh' ? session(valid) : c.auth === `Bearer ${valid}` ? json(200, { ok: 1 }) : json(401)))
    await api('/api/a')
    expect(useAuthStore.getState().accessToken).toBe('T2')
    valid = 'T3' // 15 menit kemudian T2 pun kedaluwarsa
    await api('/api/b')
    expect(useAuthStore.getState().accessToken).toBe('T3')
    expect(refreshCalls(calls)).toHaveLength(2)
  })

  it('refresh ditolak (401): pemanggil menerima 401 asli, permintaan tidak diulang, token tidak berubah', async () => {
    signIn('T1')
    const calls = fakeFetch((c) => (c.path === '/api/auth/refresh' ? json(401, { error: 'sesi berakhir' }) : json(401, { error: 'token kedaluwarsa' })))
    vi.useFakeTimers()
    const p = api('/api/galleries').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(RACE_RETRY_MS + 50)
    const err = await p
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(401)
    expect((err as ApiError).message).toBe('token kedaluwarsa')
    expect(calls.filter((c) => c.path === '/api/galleries')).toHaveLength(1)
    expect(useAuthStore.getState().accessToken).toBe('T1')
  })

  it('refresh gagal karena jaringan atau 5xx: galat BUKAN 401, supaya pengguna tidak dikeluarkan', async () => {
    for (const failure of ['jaringan', '500'] as const) {
      cancelRefresh()
      signIn('T1')
      fakeFetch((c) => {
        if (c.path !== '/api/auth/refresh') return json(401)
        if (failure === 'jaringan') throw new TypeError('Failed to fetch')
        return json(500)
      })
      const err = (await api('/api/galleries').catch((e: unknown) => e)) as ApiError
      expect(err).toBeInstanceOf(ApiError)
      expect(err.status).toBe(0)
      expect(useAuthStore.getState().user).not.toBeNull()
    }
  })

  it('hanya mengulang sekali: bila token baru pun ditolak, 401 diteruskan dan refresh tidak berulang', async () => {
    signIn('T1')
    const calls = fakeFetch((c) => (c.path === '/api/auth/refresh' ? session('T2') : json(401, { error: 'dilarang' })))
    const err = (await api('/api/galleries').catch((e: unknown) => e)) as ApiError
    expect(err.status).toBe(401)
    expect(calls.filter((c) => c.path === '/api/galleries')).toHaveLength(2)
    expect(refreshCalls(calls)).toHaveLength(1)
  })

  it('permintaan tanpa auth (login) tidak pernah memicu refresh', async () => {
    signIn('T1')
    const calls = fakeFetch(() => json(401, { error: 'email atau kata sandi salah' }))
    const err = (await api('/api/auth/login', { method: 'POST', body: {}, auth: false }).catch((e: unknown) => e)) as ApiError
    expect(err.status).toBe(401)
    expect(calls).toHaveLength(1)
  })

  it('tanpa token di memori, 401 tidak memicu refresh', async () => {
    const calls = fakeFetch(() => json(401))
    await expect(api('/api/galleries')).rejects.toMatchObject({ status: 401 })
    expect(refreshCalls(calls)).toHaveLength(0)
  })

  it('POST dengan isi diulang utuh setelah refresh', async () => {
    signIn('T1')
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (pathOf(url) === '/api/auth/refresh') return session('T2')
        bodies.push(String(init?.body))
        return (init?.headers as Record<string, string>).Authorization === 'Bearer T2' ? json(200, { id: 'g1' }) : json(401)
      })
    )
    await expect(api('/api/galleries', { method: 'POST', body: { title: 'Cila' } })).resolves.toEqual({ id: 'g1' })
    expect(bodies).toEqual(['{"title":"Cila"}', '{"title":"Cila"}'])
  })

  it('apiBlob (gambar pratinjau) ikut diperpanjang dan diulang', async () => {
    signIn('T1')
    const calls = fakeFetch((c) => {
      if (c.path === '/api/auth/refresh') return session('T2')
      return c.auth === 'Bearer T2' ? new Response('gambar', { status: 200 }) : json(401)
    })
    const blob = await apiBlob('/api/galleries/g/img/0/thumb')
    expect(await blob.text()).toBe('gambar')
    expect(refreshCalls(calls)).toHaveLength(1)
  })

  it('keluar selagi refresh berjalan: sesi tidak hidup lagi dan permintaan menerima 401', async () => {
    signIn('T1')
    let finish!: () => void
    const gate = new Promise<void>((r) => (finish = r))
    fakeFetch(async (c) => {
      if (c.path === '/api/auth/refresh') {
        await gate
        return session('T2')
      }
      if (c.path === '/api/auth/logout') return new Response(null, { status: 204 })
      return json(401)
    })
    const p = api('/api/galleries').catch((e: unknown) => e)
    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => pathOf(u) === '/api/auth/refresh')).toBe(true))
    await logout()
    finish()
    const err = (await p) as ApiError
    expect(err.status).toBe(401)
    expect(useAuthStore.getState().user).toBeNull()
    expect(useAuthStore.getState().accessToken).toBe('')
  })
})

describe('refresh antar tab (balapan)', () => {
  it('ditolak 401 sekali lalu berhasil: dicoba ulang setelah jeda singkat', async () => {
    vi.useFakeTimers()
    signIn('T1')
    let refreshes = 0
    fakeFetch((c) => {
      if (c.path === '/api/auth/refresh') return ++refreshes === 1 ? json(401, { error: 'sesi berakhir' }) : session('T2')
      return c.auth === 'Bearer T2' ? json(200, { ok: 1 }) : json(401)
    })
    const p = api('/api/galleries')
    await vi.advanceTimersByTimeAsync(RACE_RETRY_MS + 50)
    await expect(p).resolves.toEqual({ ok: 1 })
    expect(refreshes).toBe(2)
  })

  it('pemulihan sesi saat memuat halaman tidak menunggu jeda coba ulang', async () => {
    vi.useFakeTimers()
    const calls = fakeFetch(() => json(401, { error: 'tidak ada sesi' }))
    await ensureSession() // tanpa fake timer yang dimajukan: bila ada jeda, tes ini menggantung
    expect(refreshCalls(calls)).toHaveLength(1)
    expect(useAuthStore.getState().user).toBeNull()
  })
})

describe('ensureSession', () => {
  it('memulihkan sesi dari cookie refresh bila belum ada di memori', async () => {
    fakeFetch(() => session('T9'))
    await ensureSession()
    expect(useAuthStore.getState().user?.email).toBe('a@b.co')
    expect(useAuthStore.getState().accessToken).toBe('T9')
  })

  it('tidak memanggil API bila sesi sudah ada', async () => {
    signIn('T1')
    const calls = fakeFetch(() => session('T9'))
    await ensureSession()
    expect(calls).toHaveLength(0)
  })

  it('panggilan bersamaan berbagi satu permintaan', async () => {
    const calls = fakeFetch(() => session('T9'))
    await Promise.all([ensureSession(), ensureSession(), refreshSession()])
    expect(refreshCalls(calls)).toHaveLength(1)
  })
})
