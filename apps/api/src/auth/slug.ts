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

/** Nama studio awal untuk akun baru lewat Google: "Studio <nama depan>". Bisa diubah di Pengaturan. */
export function defaultStudioName(name: string | null | undefined, email: string): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? ''
  const base = first || (email.split('@')[0] ?? '').replace(/[^a-z0-9]+/gi, ' ').trim() || 'Baru'
  return `Studio ${base}`.slice(0, 100)
}

const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** Slug unik untuk studio baru: dasar dari nama + akhiran acak, supaya tidak menebak atau bentrok dengan studio lain. */
export function newStudioSlug(name: string): string {
  let suffix = ''
  for (let i = 0; i < 6; i++) suffix += CHARS[randomInt(CHARS.length)]
  return `${slugBase(name)}-${suffix}`
}
