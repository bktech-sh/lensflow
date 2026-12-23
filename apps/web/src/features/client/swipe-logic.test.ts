import { describe, expect, it } from 'vitest'
import { swipeQueue } from './swipe-logic'

describe('swipeQueue', () => {
  const photos = [0, 1, 2, 3, 4]
  it('melewatkan yang sudah dipilih dan yang sudah diputuskan, urutan tetap', () => {
    expect(swipeQueue(photos, new Set([1]), [{ n: 0, picked: false }])).toEqual([2, 3, 4])
  })
  it('keputusan yang dibatalkan membuat foto itu kembali ke depan', () => {
    expect(swipeQueue(photos, new Set(), [])[0]).toBe(0)
  })
  it('foto yang dilepas lagi setelah dipilih tidak muncul ulang', () => {
    expect(swipeQueue(photos, new Set(), [{ n: 0, picked: true }])).toEqual([1, 2, 3, 4])
  })
})
