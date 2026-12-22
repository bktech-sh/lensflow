/**
 * Hanya terima tujuan redirect berupa path di situs ini ("/galeri?x=1").
 * Menolak URL penuh, "//host", dan "/\host" supaya tidak jadi open redirect setelah login.
 */
export function safeRedirect(target: string | undefined | null, fallback = '/'): string {
  if (!target) return fallback
  if (!target.startsWith('/')) return fallback
  if (target.startsWith('//') || target.startsWith('/\\')) return fallback
  if (/[\u0000-\u001f]/.test(target)) return fallback
  return target
}
