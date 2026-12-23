export interface EmailContent {
  /** Judul di dalam email (bukan subjek). */
  heading: string
  lines: string[]
  button: { label: string; url: string }
  /** Keterangan kecil di bawah tombol. */
  note: string
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const SERIF = "'Cormorant Garamond',Georgia,'Times New Roman',serif"

/**
 * Tampilan bersama semua email. Tabel dan gaya inline karena klien email mengabaikan CSS modern.
 * Logo harus gambar PNG di web (SVG dan data URI diblokir banyak klien email). Versi teks selalu ikut dikirim.
 */
export function renderEmail(webOrigin: string, c: EmailContent): { text: string; html: string } {
  const origin = webOrigin.replace(/\/$/, '')
  const text = ['Halo,', '', ...c.lines, '', `${c.button.label}:`, c.button.url, '', 'Memora', c.note].join('\n')
  const paragraphs = c.lines
    .map((l) => `<p style="margin:0 0 8px;font:16px/1.6 ${SANS};color:#4a434a">${esc(l)}</p>`)
    .join('')
  const url = esc(c.button.url)
  const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.heading)}</title></head>
<body style="margin:0;padding:0;background:#faf8f6">
<div style="display:none;max-height:0;overflow:hidden">${esc(c.lines[0] ?? '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf8f6"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #eae4e0;border-radius:16px;overflow:hidden">
<tr><td style="height:6px;background:#6d294f;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 0"><img src="${esc(origin)}/email-logo.png" width="160" height="40" alt="Memora" style="display:block;border:0;font:600 24px ${SERIF};color:#231f23"></td></tr>
<tr><td style="padding:28px 32px 0">
<h1 style="margin:0 0 16px;font:600 28px/1.25 ${SERIF};color:#231f23">${esc(c.heading)}</h1>${paragraphs}
</td></tr>
<tr><td style="padding:20px 32px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#6d294f" style="border-radius:999px">
<a href="${url}" style="display:inline-block;padding:14px 28px;font:600 15px ${SANS};color:#ffffff;text-decoration:none;border-radius:999px">${esc(c.button.label)}</a>
</td></tr></table></td></tr>
<tr><td style="padding:24px 32px 32px">
<p style="margin:0 0 16px;font:13px/1.6 ${SANS};color:#6a6068">${esc(c.note)}</p>
<p style="margin:0;padding-top:16px;border-top:1px solid #eae4e0;font:12px/1.6 ${SANS};color:#8a8088">Tombol tidak bisa ditekan? Salin alamat ini ke browser:<br><a href="${url}" style="color:#6d294f;word-break:break-all">${url}</a></p>
</td></tr>
</table>
<p style="margin:16px 0 0;font:12px/1.6 ${SANS};color:#8a8088">Memora, galeri pilih foto untuk fotografer dan kliennya<br><a href="${esc(origin)}" style="color:#8a8088">${esc(origin.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table>
</body></html>`
  return { text, html }
}
