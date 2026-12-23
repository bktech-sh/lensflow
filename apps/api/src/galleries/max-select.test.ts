import { beforeAll, describe, expect, it } from 'vitest'
import { authSession, galleryCreated, galleryDetail } from '@memora/shared'
import { hashPassword } from '../auth/password.js'
import { makeTestApp, post } from '../auth/testing.js'
import type { UserRecord } from '../auth/store.js'
import { API_KEY, fakeDrive, folderLinkFor } from './test-helpers.js'

const PASSWORD = 'kata-sandi-benar-123'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const account = (n: number): UserRecord => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, email: `s${n}@studio.test`, name: 'X', passwordHash: hash,
  googleSub: null, studioId: `00000000-0000-4000-8000-0000000000a${n}`, studioName: `Studio ${n}`,
})

describe('ubah batas pilihan', () => {
  it('studio pemilik bisa mengubah, tidak boleh di bawah pilihan klien', async () => {
    const t = makeTestApp({ driveApiKey: API_KEY, users: [account(1), account(2)], driveFetch: fakeDrive({ a: { name: 'a.jpg' }, b: { name: 'b.jpg' } }).fetchFn })
    const login = async (n: number) => ({
      Authorization: `Bearer ${authSession.parse(await (await post(t.app, '/api/auth/login', { email: `s${n}@studio.test`, password: PASSWORD })).json()).accessToken}`,
      'Content-Type': 'application/json',
    })
    const [own, other] = [await login(1), await login(2)]
    const g = galleryCreated.parse(
      await (await t.app.request('/api/galleries', { method: 'POST', headers: own, body: JSON.stringify({ title: 'T', maxSelect: 1, folderLink: folderLinkFor(['a', 'b']) }) })).json()
    )
    await t.processor.idle()
    const set = (maxSelect: unknown, headers = own) => t.app.request(`/api/galleries/${g.id}/max`, { method: 'PATCH', headers, body: JSON.stringify({ maxSelect }) })
    const max = async () => galleryDetail.parse(await (await t.app.request(`/api/galleries/${g.id}`, { headers: own })).json()).maxSelect
    const pick = (selected: number[]) => t.app.request(`/api/s/${g.clientToken}/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selected }) })

    expect((await pick([0, 1])).status).toBe(422)
    expect((await set(2)).status).toBe(204)
    expect((await pick([0, 1])).status).toBe(200)

    expect((await set(1)).status).toBe(409)
    expect(await max()).toBe(2)
    expect((await set(null)).status).toBe(204)
    expect(await max()).toBeNull()
    for (const bad of [0, -1, 1.5, 'dua']) expect((await set(bad)).status).toBe(400)
    expect((await set(3, other)).status).toBe(404)
  })
})
