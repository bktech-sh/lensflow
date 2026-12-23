const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

interface Preview {
  title: string
  description: string
  url: string
  image: string
}

/** Halaman kecil khusus perayap pratinjau link (WhatsApp dan sejenisnya), yang tidak menjalankan JavaScript. */
function previewHtml({ title, description, url, image }: Preview): string {
  const meta = [
    ['og:type', 'website'],
    ['og:site_name', 'Memora'],
    ['og:locale', 'id_ID'],
    ['og:title', title],
    ['og:description', description],
    ['og:url', url],
    ['og:image', image],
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

/** Tanpa `gallery` (link salah atau akses ditutup) isinya umum. Foto klien sengaja tidak dipakai sebagai gambar pratinjau. */
export function sharePreviewHtml(webOrigin: string, token: string, gallery: { title: string; studio: string } | null): string {
  return previewHtml({
    title: gallery ? `${gallery.title} · ${gallery.studio}` : 'Memora: galeri foto',
    description: gallery ? 'Foto kamu sudah siap. Buka link ini dan pilih favoritmu.' : 'Galeri pilih foto untuk fotografer dan kliennya.',
    url: `${webOrigin}/s/${encodeURIComponent(token)}`,
    image: `${webOrigin}/og.png`,
  })
}

/** Pratinjau bisa muncul di grup, jadi nominal dan nama klien tidak ditulis. */
export function invoicePreviewHtml(webOrigin: string, token: string, invoice: { number: string; title: string; studio: string } | null): string {
  return previewHtml({
    title: invoice ? `Invoice ${invoice.number} · ${invoice.studio}` : 'Memora: invoice',
    description: invoice ? `${invoice.title}. Rincian tagihan dan cara bayar ada di link ini.` : 'Invoice dari fotografer.',
    url: `${webOrigin}/i/${encodeURIComponent(token)}`,
    image: `${webOrigin}/og-invoice.png`,
  })
}
