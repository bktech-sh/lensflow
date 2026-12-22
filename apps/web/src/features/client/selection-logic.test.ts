import { describe, expect, it } from 'vitest'
import { sameSelection, toggleSelection } from './selection-logic'

describe('toggleSelection', () => {
  it('menambah dengan urutan terjaga dan mencabut yang sudah ada', () => {
    expect(toggleSelection([1, 5], 3, null)).toEqual({ next: [1, 3, 5], reason: 'ok' })
    expect(toggleSelection([1, 3, 5], 3, null)).toEqual({ next: [1, 5], reason: 'ok' })
  })
  it('menolak penambahan saat batas tercapai, tapi tetap boleh mencabut', () => {
    expect(toggleSelection([1, 2], 3, 2)).toEqual({ next: [1, 2], reason: 'limit' })
    expect(toggleSelection([1, 2], 2, 2)).toEqual({ next: [1], reason: 'ok' })
  })
  it('batas null berarti tanpa batas', () => {
    const many = Array.from({ length: 500 }, (_, i) => i)
    expect(toggleSelection(many, 999, null).next).toHaveLength(501)
  })
  it('tidak mengubah array masukan', () => {
    const input = [1, 2]
    toggleSelection(input, 3, null)
    expect(input).toEqual([1, 2])
  })
})

describe('sameSelection', () => {
  it('membandingkan sebagai himpunan', () => {
    expect(sameSelection([3, 1], [1, 3])).toBe(true)
    expect(sameSelection([1], [1, 2])).toBe(false)
    expect(sameSelection([], [])).toBe(true)
  })
})
