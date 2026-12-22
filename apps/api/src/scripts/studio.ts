// Kelola studio dari laptop admin. Terhubung ke database yang sama dengan API.
//   pnpm --filter @memora/api studio list
//   pnpm --filter @memora/api studio plan <slug> <free|pro|unlimited>
import { count, eq } from 'drizzle-orm'
import { PLANS } from '@memora/shared'
import { createDb } from '../db/client.js'
import { galleries, photos, studios, users } from '../db/schema.js'
import { loadEnv } from '../env.js'
import { parseStudioArgs } from './studio-args.js'

const fmt = (n: number, max: number | null) => (max === null ? `${n}` : `${n}/${max}`)

async function main() {
  const args = parseStudioArgs(process.argv.slice(2))
  const { db, close } = createDb(loadEnv().DATABASE_URL)
  try {
    if (args.cmd === 'list') {
      const rows = await db.select({ id: studios.id, slug: studios.slug, name: studios.name, plan: studios.plan }).from(studios).orderBy(studios.createdAt)
      if (!rows.length) console.log('(belum ada studio)')
      for (const s of rows) {
        const [u] = await db.select({ n: count() }).from(users).where(eq(users.studioId, s.id))
        const [g] = await db.select({ n: count() }).from(galleries).where(eq(galleries.studioId, s.id))
        const [p] = await db.select({ n: count() }).from(photos).innerJoin(galleries, eq(galleries.id, photos.galleryId)).where(eq(galleries.studioId, s.id))
        const plan = PLANS[s.plan]
        console.log(`${s.slug.padEnd(28)} ${s.plan.padEnd(10)} akun ${u?.n ?? 0}  galeri ${fmt(g?.n ?? 0, plan.maxGalleries)}  foto ${fmt(p?.n ?? 0, plan.maxPhotos)}  ${s.name}`)
      }
    } else {
      const rows = await db.update(studios).set({ plan: args.plan }).where(eq(studios.slug, args.slug)).returning({ slug: studios.slug })
      if (rows.length !== 1) throw new Error('tidak ada studio dengan slug itu (lihat `studio list`)')
      const p = PLANS[args.plan]
      console.log(`Studio "${args.slug}" sekarang paket ${p.name} (galeri ${p.maxGalleries ?? 'tanpa batas'}, foto ${p.maxPhotos ?? 'tanpa batas'}).`)
      console.log('Galeri yang sudah ada tidak dihapus bila paket diturunkan; hanya pembuatan galeri baru yang dibatasi.')
    }
  } finally {
    await close()
  }
}

main().catch((e: unknown) => {
  console.error(`Gagal: ${e instanceof Error ? e.message : 'kesalahan tak dikenal'}`)
  process.exit(1)
})
