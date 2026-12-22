import { z } from 'zod'

export type InviteCommand =
  | { cmd: 'create'; uses: number; days: number | null; note: string | null }
  | { cmd: 'list' }
  | { cmd: 'revoke'; id: string }

const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max)

/**
 * Contoh:
 *   create [--uses 1] [--days 14] [--note "untuk Budi"]   (--days 0 = tanpa kedaluwarsa)
 *   list
 *   revoke <id>   (id = awalan id dari `list`, minimal 6 karakter)
 */
export function parseInviteArgs(argv: string[]): InviteCommand {
  const [cmd, ...rest] = argv
  if (cmd === 'list') {
    if (rest.length) throw new Error('list tidak punya opsi')
    return { cmd: 'list' }
  }
  if (cmd === 'revoke') {
    const id = rest[0]
    if (!id || rest.length !== 1 || !/^[0-9a-f-]{6,36}$/i.test(id)) throw new Error('revoke butuh id (awalan minimal 6 karakter dari `list`)')
    return { cmd: 'revoke', id: id.toLowerCase() }
  }
  if (cmd === 'create') {
    const raw: Record<string, string> = {}
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i]!
      if (!a.startsWith('--')) throw new Error(`argumen tidak dikenal: ${a}`)
      const key = a.slice(2)
      if (!['uses', 'days', 'note'].includes(key)) throw new Error(`opsi tidak dikenal: ${a}`)
      const v = rest[++i]
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} butuh nilai`)
      raw[key] = v
    }
    const res = z
      .object({ uses: int(1, 1000).default(1), days: int(0, 365).default(14), note: z.string().trim().min(1).max(200).optional() })
      .safeParse(raw)
    if (!res.success) throw new Error(res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
    return { cmd: 'create', uses: res.data.uses, days: res.data.days === 0 ? null : res.data.days, note: res.data.note ?? null }
  }
  throw new Error('pakai: create | list | revoke <id>')
}
