import { z } from 'zod'

const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(100).optional(),
  studio: z.string().trim().min(1).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'slug hanya huruf kecil, angka, dan tanda hubung')
    .max(60),
  googleOnly: z.boolean(),
})
export type CreateUserArgs = z.infer<typeof schema>

export { PASSWORD_MIN } from '@lensaflow/shared'
const ALLOWED = new Set(['email', 'name', 'studio', 'slug'])

/** Contoh: --email a@b.co --studio "Studio Ari" --slug studio-ari [--name Ari] [--google-only] */
export function parseCreateUserArgs(argv: string[]): CreateUserArgs {
  const raw: Record<string, string | boolean> = { googleOnly: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a === '--google-only') raw.googleOnly = true
    else if (a.startsWith('--')) {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} butuh nilai`)
      const key = a.slice(2)
      if (!ALLOWED.has(key)) {
        throw new Error(
          key === 'password' ? 'kata sandi tidak diterima lewat argumen; skrip akan memintanya di terminal' : `opsi tidak dikenal: ${a}`
        )
      }
      raw[key] = v
    } else throw new Error(`argumen tidak dikenal: ${a}`)
  }
  const res = schema.safeParse(raw)
  if (!res.success) throw new Error(res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  return res.data
}
