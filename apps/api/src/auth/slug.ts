import { randomInt } from 'node:crypto'

/** Dasar slug dari nama studio: huruf kecil, tanpa aksen, tanda hubung antar kata. Cocok dengan aturan slug skrip create-user. */
export function slugBase(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return base || 'studio'
}

const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** Slug unik untuk studio baru: dasar dari nama + akhiran acak, supaya tidak menebak atau bentrok dengan studio lain. */
export function newStudioSlug(name: string): string {
  let suffix = ''
  for (let i = 0; i < 6; i++) suffix += CHARS[randomInt(CHARS.length)]
  return `${slugBase(name)}-${suffix}`
}
