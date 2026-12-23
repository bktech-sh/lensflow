import { describe, expect, it } from 'vitest'
import { parseFolderLink } from './drive'

const ID = '1AbCdEfGhIjKlMnOpQrStUv_-123'

describe('parseFolderLink', () => {
  it.each([
    `https://drive.google.com/drive/folders/${ID}`,
    `https://drive.google.com/drive/folders/${ID}?usp=sharing`,
    `https://drive.google.com/drive/u/1/folders/${ID}`,
    `https://drive.google.com/open?id=${ID}`,
    `  ${ID}  `,
  ])('mengenali %s', (link) => {
    expect(parseFolderLink(link)).toEqual({ id: ID })
  })

  it('membawa resourcekey bila ada', () => {
    expect(parseFolderLink(`https://drive.google.com/drive/folders/${ID}?resourcekey=0-abc_DEF`)).toEqual({ id: ID, resourceKey: '0-abc_DEF' })
  })

  it.each([
    '',
    'halo',
    `https://drive.google.com/file/d/${ID}/view`,
    `https://evil.example/drive/folders/${ID}`,
    `https://drive.google.com.evil.example/drive/folders/${ID}`,
  ])('menolak %s', (link) => {
    expect(parseFolderLink(link)).toBeNull()
  })
})
