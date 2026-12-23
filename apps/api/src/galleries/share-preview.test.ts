import { describe, expect, it } from 'vitest'
import { makeTestApp } from '../auth/testing.js'
import { sharePreviewHtml } from './share-preview.js'

describe('pratinjau link', () => {
  it('memuat judul dan studio, dan meloloskan karakter HTML', () => {
    const html = sharePreviewHtml('https://web.test', 'abc', { title: 'Cila & "Bima" <script>', studio: 'Studio Cila' })
    expect(html).toContain('<meta property="og:image" content="https://web.test/og.png">')
    expect(html).toContain('Studio Cila')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('"Bima"')
  })

  it('link tidak dikenal tetap dapat halaman umum', async () => {
    const t = await makeTestApp()
    const res = await t.app.request('/api/s/tidak-ada/og')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('text/html')
    expect(await res.text()).toContain('Memora: galeri foto')
  })
})
