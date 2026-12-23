import { describe, expect, it } from 'vitest'
import { brandCss, brandPalette, contrast } from './brand-theme'

describe('tema warna studio', () => {
  it.each(['#ffffff', '#fde047', '#000000', '#1d4ed8', '#6d294f', '#22c55e'])('%s tetap terbaca di mode terang dan gelap', (color) => {
    const p = brandPalette(color)
    expect(contrast(p.light, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(p.light, '#f0ecef')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(p.dark, '#201a1e')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(p.deep, p.dark)).toBeGreaterThanOrEqual(4.5)
  })

  it('tidak mengubah warna yang sudah cukup gelap', () => {
    expect(brandPalette('#6d294f').light).toBe('#6d294f')
    expect(brandCss('#6d294f')).toContain('--brand-700:#6d294f')
  })
})
