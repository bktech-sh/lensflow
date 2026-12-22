/** Pembatas laju jendela-tetap di memori. Cukup untuk satu proses API; ganti ke Redis bila API dijalankan lebih dari satu replika. */
export function createRateLimiter(now: () => number = Date.now) {
  const hits = new Map<string, { count: number; resetAt: number }>()
  return {
    /** True bila masih boleh. Memakai satu jatah setiap panggilan. */
    take(key: string, max: number, windowMs: number): boolean {
      const t = now()
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k)
      const cur = hits.get(key)
      if (!cur || cur.resetAt <= t) {
        hits.set(key, { count: 1, resetAt: t + windowMs })
        return true
      }
      cur.count += 1
      return cur.count <= max
    },
    reset(key: string) {
      hits.delete(key)
    },
  }
}
export type RateLimiter = ReturnType<typeof createRateLimiter>
