import { planId, type PlanId } from '@memora/shared'

export type StudioCommand = { cmd: 'list' } | { cmd: 'plan'; slug: string; plan: PlanId }

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/**
 * list                      daftar studio: paket, jumlah akun, galeri, dan foto
 * plan <slug> <free|pro|unlimited>   ganti paket studio (setelah pembayaran lewat WhatsApp)
 */
export function parseStudioArgs(argv: string[]): StudioCommand {
  const [cmd, ...rest] = argv
  if (cmd === 'list') {
    if (rest.length) throw new Error('list tidak punya opsi')
    return { cmd: 'list' }
  }
  if (cmd === 'plan') {
    const [slug, plan, ...extra] = rest
    if (!slug || !plan || extra.length) throw new Error('pakai: plan <slug> <free|pro|unlimited>')
    if (!SLUG.test(slug) || slug.length > 60) throw new Error('slug hanya huruf kecil, angka, dan tanda hubung')
    const parsed = planId.safeParse(plan)
    if (!parsed.success) throw new Error('paket harus salah satu dari: free, pro, unlimited')
    return { cmd: 'plan', slug, plan: parsed.data }
  }
  throw new Error('pakai: list | plan <slug> <paket>')
}
