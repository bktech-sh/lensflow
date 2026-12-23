import { describe, expect, it } from 'vitest'
import { isClientPage } from './client-page'

describe('halaman klien', () => {
  it('hanya galeri, invoice, dan privasi', () => {
    expect(['/s/abc', '/i/abc', '/privacy'].every(isClientPage)).toBe(true)
    expect(['/', '/settings', '/sign-in', '/galleries/1', '/admin'].some(isClientPage)).toBe(false)
  })
})
