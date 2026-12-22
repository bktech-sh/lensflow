import { describe, expect, it } from 'vitest';
import { clientToken, createGalleryInput, setSelectionInput } from './index';

describe('shared schemas', () => {
  it('menolak token klien yang terlalu pendek atau berkarakter aneh', () => {
    expect(clientToken.safeParse('abc').success).toBe(false);
    expect(clientToken.safeParse('a'.repeat(31) + '!').success).toBe(false);
    expect(clientToken.safeParse('A'.repeat(32)).success).toBe(true);
  });
  it('createGalleryInput memberi default dan membatasi jumlah foto', () => {
    const ok = createGalleryInput.parse({ title: ' Cila ', driveFileIds: ['x'] });
    expect(ok.title).toBe('Cila');
    expect('studioName' in ok).toBe(false);
    expect(ok.maxSelect).toBeNull();
    expect(createGalleryInput.safeParse({ title: 'x', driveFileIds: [] }).success).toBe(false);
  });
  it('setSelectionInput menolak angka negatif atau pecahan', () => {
    expect(setSelectionInput.safeParse({ selected: [0, 2] }).success).toBe(true);
    expect(setSelectionInput.safeParse({ selected: [-1] }).success).toBe(false);
    expect(setSelectionInput.safeParse({ selected: [1.5] }).success).toBe(false);
  });
});

import { galleryListItem, googleLoginInput, loginInput, setAccessInput } from './index';

describe('auth schemas', () => {
  it('loginInput merapikan email (trim, huruf kecil) dan menolak email salah', () => {
    expect(loginInput.parse({ email: '  Ari@Example.COM ', password: 'x' }).email).toBe('ari@example.com');
    expect(loginInput.safeParse({ email: 'bukan-email', password: 'x' }).success).toBe(false);
    expect(loginInput.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
  it('googleLoginInput butuh credential dan nonce yang panjangnya wajar', () => {
    expect(googleLoginInput.safeParse({ credential: 'x'.repeat(30), nonce: 'n'.repeat(16) }).success).toBe(true);
    expect(googleLoginInput.safeParse({ credential: 'pendek', nonce: 'n'.repeat(16) }).success).toBe(false);
    expect(googleLoginInput.safeParse({ credential: 'x'.repeat(30), nonce: 'pendek' }).success).toBe(false);
  });
  it('galleryListItem menolak status di luar daftar', () => {
    const ok = { id: '1', title: 't', status: 'ready', createdAt: 'x', total: 1, ready: 1, failed: 0, accessClosed: false, selectedCount: 0, submittedAt: null, changedSinceSubmit: false };
    expect(galleryListItem.safeParse(ok).success).toBe(true);
    expect(galleryListItem.safeParse({ ...ok, status: 'aneh' }).success).toBe(false);
  });
  it('galleryListItem mewajibkan accessClosed bertipe boolean', () => {
    const ok = { id: '1', title: 't', status: 'ready', createdAt: 'x', total: 1, ready: 1, failed: 0, accessClosed: true, selectedCount: 0, submittedAt: null, changedSinceSubmit: false };
    expect(galleryListItem.safeParse(ok).success).toBe(true);
    const { accessClosed: _omit, ...without } = ok;
    expect(galleryListItem.safeParse(without).success).toBe(false);
    expect(galleryListItem.safeParse({ ...ok, accessClosed: 'ya' }).success).toBe(false);
  });
  it('setAccessInput hanya menerima boolean', () => {
    expect(setAccessInput.safeParse({ closed: true }).success).toBe(true);
    expect(setAccessInput.safeParse({ closed: false }).success).toBe(true);
    for (const bad of [{}, { closed: 1 }, { closed: 'true' }, null]) expect(setAccessInput.safeParse(bad).success).toBe(false);
  });
});
