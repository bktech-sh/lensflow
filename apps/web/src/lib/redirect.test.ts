import { describe, expect, it } from 'vitest'
import { safeRedirect } from './redirect'

describe('safeRedirect', () => {
  it('menerima path internal', () => {
    expect(safeRedirect('/')).toBe('/')
    expect(safeRedirect('/galeri/12?tab=a#x')).toBe('/galeri/12?tab=a#x')
  })
  it('menolak URL luar dan trik protokol-relatif', () => {
    for (const bad of ['https://jahat.example', '//jahat.example', '/\\jahat.example', 'javascript:alert(1)', 'jahat.example', '/ok\n//x'])
      expect(safeRedirect(bad)).toBe('/')
  })
  it('memakai fallback bila kosong', () => {
    expect(safeRedirect(undefined, '/awal')).toBe('/awal')
    expect(safeRedirect('', '/awal')).toBe('/awal')
  })
})
