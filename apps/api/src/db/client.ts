import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export function createDb(url: string) {
  // prepare:false agar tetap jalan bila suatu saat memakai transaction pooler Supabase.
  const client = postgres(url, { max: 10, prepare: false, idle_timeout: 20, connect_timeout: 10 });
  const db = drizzle(client, { schema });
  return { db, client, close: () => client.end({ timeout: 5 }) };
}
export type Db = ReturnType<typeof createDb>['db'];
