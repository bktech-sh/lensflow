// Menurunkan seluruh warna tema dari satu warna pilihan studio, dengan keterbacaan yang dijamin.

type Rgb = [number, number, number]

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** Campuran dua warna; `t` = porsi warna kedua. */
export const mix = (a: string, b: string, t: number) => {
  const x = parse(a)
  const y = parse(b)
  return toHex(x.map((v, i) => v + (y[i]! - v) * t) as Rgb)
}

const luminance = (hex: string) => {
  const [r, g, b] = parse(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Rasio kontras WCAG antara dua warna. */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Geser warna ke arah `toward` sampai cukup kontras terhadap `against`. */
function readable(color: string, against: string, toward: string, min: number) {
  let out = color
  for (let t = 0.05; contrast(out, against) < min && t <= 1; t += 0.05) out = mix(color, toward, t)
  return out
}

export function brandPalette(color: string) {
  // Terang: cukup gelap untuk teks di latar krem dan untuk teks putih di atasnya.
  const light = readable(color, '#f0ecef', '#000000', 4.5)
  // Gelap: cukup terang di atas kartu gelap.
  const dark = readable(color, '#2a2027', '#ffffff', 6)
  const deep = mix(light, '#000000', 0.58)
  return { light, dark, deep, mid: mix(light, '#ffffff', 0.12), shade: mix(light, '#000000', 0.4) }
}

/** CSS yang menimpa token theme.css. `:root:root` supaya menang tanpa bergantung urutan stylesheet. */
export function brandCss(color: string) {
  const p = brandPalette(color)
  return `:root:root{--brand-300:${p.dark};--brand-600:${p.mid};--brand-700:${p.light};--brand-800:${p.shade};--brand-900:${p.deep};--primary-foreground:#ffffff;--secondary:${mix('#ffffff', p.light, 0.08)};--secondary-foreground:${p.shade};--accent:${mix('#ffffff', p.light, 0.12)};--ring:${p.light}66;--sidebar:${mix('#faf8f6', p.light, 0.05)};--sidebar-accent:${mix('#faf8f6', p.light, 0.12)}}
:root.dark{--primary-foreground:${p.deep};--secondary:${mix('#201a1e', p.dark, 0.1)};--secondary-foreground:#f6f1f4;--accent:${mix('#201a1e', p.dark, 0.1)};--ring:${p.dark}73;--sidebar:#120e12;--sidebar-accent:${mix('#120e12', p.dark, 0.12)}}`
}
