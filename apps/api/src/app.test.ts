import { describe, expect, it, vi } from 'vitest';
import { makeTestApp } from './auth/testing.js';

const make = (pingDb: () => Promise<boolean> = async () => true) => makeTestApp({ pingDb }).app;

describe('app', () => {
  it('/health menjawab ok dan membawa header keamanan', async () => {
    const res = await make().request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-request-id')).toBeTruthy();
    // Gambar dimuat dari web di subdomain lain: CORP bawaan 'same-origin' akan memblokirnya.
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-site');
  });
  it('/health/db 503 saat database mati, tanpa membocorkan detail', async () => {
    const res = await make(async () => { throw new Error('password=rahasia host=db.internal'); }).request('/health/db');
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/rahasia|internal/);
  });
  it('rute tak dikenal menjawab 404 JSON', async () => {
    const res = await make().request('/tidak-ada');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'tidak ditemukan' });
  });
  it('CORS hanya mengizinkan asal web yang terdaftar', async () => {
    const ok = await make().request('/api/x', { headers: { Origin: 'http://localhost:5391' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5391');
    const bad = await make().request('/api/x', { headers: { Origin: 'https://jahat.example' } });
    expect(bad.headers.get('access-control-allow-origin')).not.toBe('https://jahat.example');
  });
  it('error tak terduga: 500 generik, detail hanya di log', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = make();
    app.get('/boom', () => { throw new Error('SELECT * FROM users password=abc'); });
    const res = await app.request('/boom');
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/SELECT|password/);
    spy.mockRestore();
  });
});
