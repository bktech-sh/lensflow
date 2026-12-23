const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * Halaman kecil khusus perayap pratinjau link (WhatsApp dan sejenisnya), yang tidak menjalankan JavaScript.
 * Tanpa `gallery` (link salah atau akses ditutup) isinya umum. Foto klien sengaja tidak dipakai sebagai gambar pratinjau.
 */
export function sharePreviewHtml(webOrigin: string, token: string, gallery: { title: string; studio: string } | null): string {
  const title = gallery ? `${gallery.title} · ${gallery.studio}` : 'Memora: galeri foto'
  const description = gallery ? 'Foto kamu sudah siap. Buka link ini dan pilih favoritmu.' : 'Galeri pilih foto untuk fotografer dan kliennya.'
  const url = `${webOrigin}/s/${encodeURIComponent(token)}`
  const meta = [
    ['og:type', 'website'],
    ['og:site_name', 'Memora'],
    ['og:locale', 'id_ID'],
    ['og:title', title],
    ['og:description', description],
    ['og:url', url],
    ['og:image', `${webOrigin}/og.png`],
    ['og:image:width', '1200'],
    ['og:image:height', '630'],
  ].map(([p, v]) => `<meta property="${p}" content="${esc(v!)}">`)
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="robots" content="noindex, nofollow">
<meta name="description" content="${esc(description)}">
<meta name="twitter:card" content="summary_large_image">
${meta.join('\n')}
</head><body><a href="${esc(url)}">${esc(title)}</a></body></html>`
}
