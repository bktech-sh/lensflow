import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL belum diisi (apps/api/.env.local).');
  process.exit(1);
}
// Migrasi memakai 1 koneksi. Pakai koneksi langsung atau session pooler, bukan transaction pooler.
const client = postgres(url, { max: 1, prepare: false });
try {
  await migrate(drizzle(client), { migrationsFolder: new URL('../../drizzle', import.meta.url).pathname });
  console.log('Migrasi selesai.');
} finally {
  await client.end({ timeout: 5 });
}
