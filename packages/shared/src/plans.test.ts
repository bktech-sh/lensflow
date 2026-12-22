import { describe, expect, it } from 'vitest'
import { PLANS, quotaCheck, quotaMessage, studioUsage, usageLine, type StudioUsage } from './plans'

describe('quotaCheck', () => {
  it('Gratis: galeri ke-3 boleh, ke-4 ditolak (batas galeri)', () => {
    expect(quotaCheck('free', { galleries: 2, photos: 0 }, 10)).toBeNull()
    expect(quotaCheck('free', { galleries: 3, photos: 0 }, 10)).toEqual({ reason: 'galleries', limit: 3, used: 3 })
  })
  it('Gratis: tepat 300 foto boleh, 301 ditolak (batas foto, termasuk foto galeri ini)', () => {
    expect(quotaCheck('free', { galleries: 0, photos: 0 }, 300)).toBeNull()
    expect(quotaCheck('free', { galleries: 0, photos: 0 }, 301)).toEqual({ reason: 'photos', limit: 300, used: 0 })
    expect(quotaCheck('free', { galleries: 1, photos: 200 }, 100)).toBeNull()
    expect(quotaCheck('free', { galleries: 1, photos: 200 }, 101)).toEqual({ reason: 'photos', limit: 300, used: 200 })
  })
  it('batas galeri diperiksa lebih dulu daripada batas foto', () => {
    expect(quotaCheck('free', { galleries: 3, photos: 300 }, 1)?.reason).toBe('galleries')
  })
  it('Pro dan Tanpa batas lebih longgar; null berarti tanpa batas', () => {
    expect(quotaCheck('pro', { galleries: 3, photos: 300 }, 1)).toBeNull()
    expect(quotaCheck('pro', { galleries: 50, photos: 0 }, 1)?.reason).toBe('galleries')
    expect(quotaCheck('unlimited', { galleries: 10_000, photos: 10_000_000 }, 50_000)).toBeNull()
    expect(PLANS.unlimited.maxGalleries).toBeNull()
  })
  it('semua paket punya nama dan batas yang masuk akal (paket makin tinggi tidak lebih sempit)', () => {
    const { free, pro } = PLANS
    expect(free.maxGalleries! < pro.maxGalleries!).toBe(true)
    expect(free.maxPhotos! < pro.maxPhotos!).toBe(true)
    for (const p of Object.values(PLANS)) expect(p.name.length).toBeGreaterThan(0)
  })
})

describe('pesan dan ringkasan', () => {
  it('pesan menyebut paket, batas, terpakai, dan jalan keluar', () => {
    const g = quotaMessage('free', { reason: 'galleries', limit: 3, used: 3 }, 10)
    expect(g).toMatch(/Gratis/)
    expect(g).toMatch(/maksimal 3 galeri/)
    expect(g).toMatch(/hubungi admin Memora/i)
    const p = quotaMessage('free', { reason: 'photos', limit: 300, used: 200 }, 150)
    expect(p).toMatch(/300 foto/)
    expect(p).toMatch(/terpakai 200/)
    expect(p).toMatch(/menambah 150/)
  })
  it('ringkasan satu baris; paket tanpa batas hanya menampilkan jumlah', () => {
    const free: StudioUsage = { plan: 'free', planName: 'Gratis', limits: { maxGalleries: 3, maxPhotos: 300 }, used: { galleries: 1, photos: 16 } }
    expect(usageLine(free)).toBe('Paket Gratis · 1 dari 3 galeri · 16 dari 300 foto')
    const un: StudioUsage = { plan: 'unlimited', planName: 'Tanpa batas', limits: { maxGalleries: null, maxPhotos: null }, used: { galleries: 7, photos: 900 } }
    expect(usageLine(un)).toBe('Paket Tanpa batas · 7 galeri · 900 foto')
  })
  it('skema studioUsage menolak paket yang tidak dikenal', () => {
    expect(studioUsage.safeParse({ plan: 'gold', planName: 'x', limits: { maxGalleries: 1, maxPhotos: 1 }, used: { galleries: 0, photos: 0 } }).success).toBe(false)
  })
})
