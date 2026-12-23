import { describe, expect, it } from 'vitest'
import { renderEmail } from './email-layout.js'

const content = { heading: 'Judul', lines: ['Untuk "<img src=x>" & kawan.'], button: { label: 'Buka', url: 'https://web.test/x#token=a.b-c_d' }, note: 'Catatan.' }

describe('renderEmail', () => {
  it('memuat logo dari web, tombol, dan versi teks dengan tautan yang sama', () => {
    const { text, html } = renderEmail('https://web.test/', content)
    expect(html).toContain('src="https://web.test/email-logo.png"')
    expect(html).toContain('href="https://web.test/x#token=a.b-c_d"')
    expect(text).toContain('https://web.test/x#token=a.b-c_d')
    expect(text).toContain('Catatan.')
  })
  it('isi dari pengguna tidak bisa menyisipkan HTML', () => {
    expect(renderEmail('https://web.test', content).html).not.toContain('<img src=x>')
  })
})
