import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const base = { DATABASE_URL: 'postgresql://u:p@h:5432/d', JWT_SECRET: 'x'.repeat(32) };

describe('loadEnv', () => {
  it('menerima konfigurasi minimal dan memberi default', () => {
    const e = loadEnv(base);
    expect(e.PORT).toBe(3000);
    expect(e.WEB_ORIGINS).toEqual(['http://localhost:5391']);
  });
  it('memecah WEB_ORIGINS dengan koma', () => {
    expect(loadEnv({ ...base, WEB_ORIGINS: 'https://a.com, https://b.com' }).WEB_ORIGINS).toEqual(['https://a.com', 'https://b.com']);
  });
  it('menolak JWT_SECRET pendek dan menyebut nama variabel, bukan nilainya', () => {
    expect(() => loadEnv({ ...base, JWT_SECRET: 'pendek-rahasia' })).toThrow(/JWT_SECRET/);
    try { loadEnv({ ...base, JWT_SECRET: 'pendek-rahasia' }); } catch (e) { expect(String(e)).not.toContain('pendek-rahasia'); }
  });
  it('menolak DATABASE_URL yang bukan postgres', () => {
    expect(() => loadEnv({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
  });
  it('S3 harus diisi semua atau kosong semua', () => {
    expect(() => loadEnv({ ...base, S3_BUCKET: 'b' })).toThrow(/S3_/);
    const full = { S3_ENDPOINT: 'https://abc.storage.supabase.co/storage/v1/s3', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' };
    expect(() => loadEnv({ ...base, ...full })).not.toThrow();
    expect(loadEnv({ ...base, ...full }).S3_REGION).toBe('auto');
    expect(loadEnv({ ...base, ...full, S3_REGION: 'ap-southeast-1' }).S3_REGION).toBe('ap-southeast-1');
    expect(() => loadEnv({ ...base, ...full, S3_ENDPOINT: 'bukan url' })).toThrow(/S3_ENDPOINT/);
  });
});
