/** Satu keputusan di mode geser. Hanya hidup di memori: "lewati" tidak disimpan ke server. */
export type Decision = { n: number; picked: boolean }

/** Foto yang masih perlu diputuskan, dalam urutan galeri. Yang sudah dipilih atau sudah diputuskan tidak ikut. */
export function swipeQueue(photos: number[], selected: Set<number>, decisions: Decision[]): number[] {
  const decided = new Set(decisions.map((d) => d.n))
  return photos.filter((n) => !selected.has(n) && !decided.has(n))
}
