import { brandCss } from '@/lib/brand-theme'

/** Menerapkan warna studio selama komponen ini terpasang. Tanpa warna, tema Memora yang berlaku. */
export function BrandTheme({ color }: { color?: string | null }) {
  // Hanya #rrggbb yang boleh masuk ke <style>.
  return color && /^#[0-9a-f]{6}$/i.test(color) ? <style>{brandCss(color)}</style> : null
}
