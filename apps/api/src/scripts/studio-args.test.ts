import { describe, expect, it } from 'vitest'
import { parseStudioArgs } from './studio-args.js'

describe('parseStudioArgs', () => {
  it('list tanpa opsi', () => {
    expect(parseStudioArgs(['list'])).toEqual({ cmd: 'list' })
    expect(() => parseStudioArgs(['list', 'x'])).toThrow()
  })
  it('plan <slug> <paket> menerima paket yang dikenal', () => {
    expect(parseStudioArgs(['plan', 'arimoto', 'pro'])).toEqual({ cmd: 'plan', slug: 'arimoto', plan: 'pro' })
    expect(parseStudioArgs(['plan', 'lensa-senja-ab12cd', 'unlimited'])).toMatchObject({ plan: 'unlimited' })
  })
  it('menolak paket asing, slug berbahaya, argumen kurang atau lebih, dan perintah lain', () => {
    for (const bad of [['plan', 'arimoto', 'gold'], ['plan', 'Ari Moto', 'pro'], ["plan", "x'; drop table studios;--", 'pro'], ['plan', 'arimoto'], ['plan'], ['plan', 'a', 'pro', 'lebih'], ['hapus'], []]) {
      expect(() => parseStudioArgs(bad), bad.join(' ')).toThrow()
    }
  })
})
