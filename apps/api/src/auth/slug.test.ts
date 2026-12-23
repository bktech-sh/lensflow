import { describe, expect, it } from 'vitest'
import { newStudioSlug, slugBase } from './slug.js'

describe('slug studio', () => {
  it('dasar slug: tanpa aksen dan simbol, selalu cocok aturan slug', () => {
    expect(slugBase('Studio Café Ñandú!')).toBe('studio-cafe-nandu')
    expect(slugBase('   ')).toBe('studio')
    expect(slugBase('🎉🎉')).toBe('studio')
    expect(slugBase('a'.repeat(100)).length).toBeLessThanOrEqual(40)
    for (const n of ['Lensa Senja', '---x---', 'A  B   C']) expect(newStudioSlug(n)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })
  it('akhiran acak membuat dua studio bernama sama tidak bentrok', () => {
    expect(newStudioSlug('Lensa Senja')).not.toBe(newStudioSlug('Lensa Senja'))
  })
})
