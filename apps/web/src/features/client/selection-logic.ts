export type ToggleResult = { next: number[]; reason: 'ok' | 'limit' }

/** Menambah atau mencabut satu foto dari pilihan. Hasil selalu terurut dan tanpa duplikat. */
export function toggleSelection(selected: number[], n: number, max: number | null): ToggleResult {
  if (selected.includes(n)) return { next: selected.filter((x) => x !== n), reason: 'ok' }
  if (max !== null && selected.length >= max) return { next: selected, reason: 'limit' }
  return { next: [...selected, n].sort((a, b) => a - b), reason: 'ok' }
}

export function sameSelection(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false
  const sb = [...b].sort((x, y) => x - y)
  return [...a].sort((x, y) => x - y).every((v, i) => v === sb[i])
}
