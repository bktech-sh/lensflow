// Membuat akun fotografer (dan studionya bila belum ada). Pendaftaran publik tidak ada: akun dibuat admin lewat skrip ini.
// Kata sandi dibaca dari terminal tanpa tampil di layar. Jangan menaruhnya di argumen atau riwayat shell.
//   pnpm --filter @lensaflow/api user:create --email a@b.co --studio "Studio Ari" --slug studio-ari --name Ari
//   tambahkan --google-only untuk akun yang hanya masuk lewat Google (tanpa kata sandi)
import { createInterface } from 'node:readline'
import { eq } from 'drizzle-orm'
import { hashPassword, MAX_PASSWORD_LENGTH } from '../auth/password.js'
import { createDb } from '../db/client.js'
import { studios, users } from '../db/schema.js'
import { loadEnv } from '../env.js'
import { parseCreateUserArgs, PASSWORD_MIN } from './create-user-args.js'

function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    const w = rl as unknown as { _writeToOutput: (s: string) => void }
    let muted = false
    const original = w._writeToOutput.bind(rl)
    w._writeToOutput = (s) => (muted ? undefined : original(s))
    rl.question(prompt, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
    muted = true
  })
}

async function main() {
  const args = parseCreateUserArgs(process.argv.slice(2))
  let passwordHash: string | null = null
  if (!args.googleOnly) {
    const pw = await askHidden('Kata sandi: ')
    if (pw.length < PASSWORD_MIN || pw.length > MAX_PASSWORD_LENGTH) {
      throw new Error(`kata sandi harus ${PASSWORD_MIN}-${MAX_PASSWORD_LENGTH} karakter`)
    }
    if (pw !== (await askHidden('Ulangi kata sandi: '))) throw new Error('kata sandi tidak sama')
    passwordHash = await hashPassword(pw)
  }

  const { db, close } = createDb(loadEnv().DATABASE_URL)
  try {
    if ((await db.select({ id: users.id }).from(users).where(eq(users.email, args.email)).limit(1)).length) {
      throw new Error('email itu sudah terdaftar')
    }
    await db.transaction(async (tx) => {
      await tx.insert(studios).values({ slug: args.slug, name: args.studio }).onConflictDoNothing({ target: studios.slug })
      const [studio] = await tx.select({ id: studios.id }).from(studios).where(eq(studios.slug, args.slug)).limit(1)
      if (!studio) throw new Error('gagal membuat studio')
      await tx.insert(users).values({ studioId: studio.id, email: args.email, name: args.name ?? null, passwordHash })
    })
    console.log(`Akun ${args.email} dibuat di studio "${args.slug}"${args.googleOnly ? ' (khusus Google)' : ''}.`)
  } finally {
    await close()
  }
}

main().catch((e: unknown) => {
  console.error(`Gagal: ${e instanceof Error ? e.message : 'kesalahan tak dikenal'}`)
  process.exit(1)
})
