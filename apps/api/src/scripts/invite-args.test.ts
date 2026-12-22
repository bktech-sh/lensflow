import { describe, expect, it } from 'vitest'
import { parseInviteArgs } from './invite-args.js'

describe('parseInviteArgs', () => {
  it('create: bawaan 1 pakai, 14 hari, tanpa catatan', () => {
    expect(parseInviteArgs(['create'])).toEqual({ cmd: 'create', uses: 1, days: 14, note: null })
  })
  it('create: opsi lengkap, dan --days 0 berarti tanpa kedaluwarsa', () => {
    expect(parseInviteArgs(['create', '--uses', '5', '--days', '30', '--note', 'untuk Budi'])).toEqual({ cmd: 'create', uses: 5, days: 30, note: 'untuk Budi' })
    expect(parseInviteArgs(['create', '--days', '0'])).toMatchObject({ days: null })
  })
  it('create: menolak nilai di luar batas, bukan angka, opsi asing, dan nilai hilang', () => {
    for (const bad of [['--uses', '0'], ['--uses', '1001'], ['--uses', 'dua'], ['--days', '-1'], ['--days', '366'], ['--uses', '1.5'], ['--foo', 'x'], ['--uses'], ['--note', '   '], ['polos']]) {
      expect(() => parseInviteArgs(['create', ...bad]), bad.join(' ')).toThrow()
    }
  })
  it('list tanpa opsi; revoke butuh satu id yang berbentuk awalan uuid', () => {
    expect(parseInviteArgs(['list'])).toEqual({ cmd: 'list' })
    expect(() => parseInviteArgs(['list', 'x'])).toThrow()
    expect(parseInviteArgs(['revoke', 'ABCDEF12'])).toEqual({ cmd: 'revoke', id: 'abcdef12' })
    for (const bad of [[], ['abc'], ['zzzzzz'], ['abcdef12', 'abcdef12'], ["abcdef'; drop table"]]) expect(() => parseInviteArgs(['revoke', ...bad])).toThrow()
  })
  it('perintah tidak dikenal atau kosong ditolak dengan petunjuk', () => {
    expect(() => parseInviteArgs([])).toThrow(/create \| list \| revoke/)
    expect(() => parseInviteArgs(['hapus'])).toThrow()
  })
})
