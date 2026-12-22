// Kelola kode undangan pendaftaran fotografer. Kode asli hanya tampil sekali saat dibuat; database menyimpan hash-nya.
//   pnpm --filter @memora/api invite create [--uses 1] [--days 14] [--note "untuk Budi"]
//   pnpm --filter @memora/api invite list
//   pnpm --filter @memora/api invite revoke <id>
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { generateInviteCode, hashInviteCode, inviteStatus, normalizeInviteCode } from '../auth/invites.js'
import { createDb } from '../db/client.js'
import { inviteCodes } from '../db/schema.js'
import { loadEnv } from '../env.js'
import { parseInviteArgs } from './invite-args.js'

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '-')

async function main() {
  const args = parseInviteArgs(process.argv.slice(2))
  const { db, close } = createDb(loadEnv().DATABASE_URL)
  try {
    const now = new Date()
    if (args.cmd === 'create') {
      const code = generateInviteCode()
      const expiresAt = args.days === null ? null : new Date(now.getTime() + args.days * 86_400_000)
      await db.insert(inviteCodes).values({ codeHash: hashInviteCode(normalizeInviteCode(code)), note: args.note, maxUses: args.uses, expiresAt })
      console.log(`Kode: ${code}`)
      console.log(`Jatah pakai: ${args.uses} | berlaku sampai: ${day(expiresAt)}${args.note ? ` | catatan: ${args.note}` : ''}`)
      console.log('Simpan sekarang. Kode ini tidak bisa ditampilkan lagi.')
    } else if (args.cmd === 'list') {
      const rows = await db.select().from(inviteCodes).orderBy(desc(inviteCodes.createdAt)).limit(50)
      if (!rows.length) console.log('(belum ada kode)')
      for (const r of rows) {
        console.log(`${r.id.slice(0, 8)}  ${inviteStatus(r, now).padEnd(11)} ${r.usedCount}/${r.maxUses}  sampai ${day(r.expiresAt)}  ${r.note ?? ''}`)
      }
    } else {
      const matches = await db
        .select({ id: inviteCodes.id })
        .from(inviteCodes)
        .where(and(sql`${inviteCodes.id}::text like ${`${args.id}%`}`, isNull(inviteCodes.revokedAt)))
        .limit(2)
      if (matches.length === 0) throw new Error('tidak ada kode aktif dengan id itu')
      if (matches.length > 1) throw new Error('awalan id ambigu, tulis lebih panjang')
      await db.update(inviteCodes).set({ revokedAt: now }).where(and(eq(inviteCodes.id, matches[0]!.id), isNull(inviteCodes.revokedAt)))
      console.log(`Kode ${matches[0]!.id.slice(0, 8)} dicabut. Akun yang sudah dibuat dengannya tidak terpengaruh.`)
    }
  } finally {
    await close()
  }
}

main().catch((e: unknown) => {
  console.error(`Gagal: ${e instanceof Error ? e.message : 'kesalahan tak dikenal'}`)
  process.exit(1)
})
