export interface UserRecord {
  id: string
  email: string
  name: string | null
  passwordHash: string | null
  googleSub: string | null
  studioId: string
  studioName: string
}

export interface RefreshRecord {
  id: string
  userId: string
  familyId: string
  expiresAt: Date
  revokedAt: Date | null
}

export interface NewRefresh {
  userId: string
  tokenHash: string
  familyId: string
  expiresAt: Date
}

export interface RegisterWithInvite {
  codeHash: string
  email: string
  name: string
  studioName: string
  passwordHash: string
  /** Dipanggil lagi bila slug bentrok. */
  newSlug: () => string
  now: Date
}
export interface RegisterWithGoogle {
  sub: string
  email: string
  name: string | null
  studioName: string
  newSlug: () => string
  now: Date
}
export type RegisterGoogleResult = { ok: true; user: UserRecord } | { ok: false; reason: 'taken' }
export type RegisterResult = { ok: true; user: UserRecord } | { ok: false; reason: 'invalid_code' | 'email_taken' }

/** Akses data auth. Dipisah dari rute supaya logika bisa diuji tanpa database. */
export interface AuthStore {
  userByEmail(email: string): Promise<UserRecord | null>
  userById(id: string): Promise<UserRecord | null>
  userByGoogleSub(sub: string): Promise<UserRecord | null>
  /** Mengunci akun ke identitas Google. Hanya berhasil bila akun belum terkait Google mana pun. */
  linkGoogleSub(userId: string, sub: string): Promise<boolean>
  createRefresh(r: NewRefresh): Promise<void>
  refreshByHash(tokenHash: string): Promise<RefreshRecord | null>
  /** Mencabut token lama dan menyimpan penggantinya secara atomik. False bila token lama sudah tercabut (balapan atau dipakai ulang). */
  rotateRefresh(oldId: string, next: NewRefresh, now: Date): Promise<boolean>
  revokeFamily(familyId: string, now: Date): Promise<void>
  /** Mengubah nama pengguna dan nama studionya (studio diambil dari pengguna itu, bukan dari masukan). False bila pengguna tidak ada. */
  updateProfile(userId: string, profile: { name: string; studioName: string }): Promise<boolean>
  /** Mengganti hash kata sandi dan mencabut SEMUA refresh token pengguna, dalam satu transaksi. False bila pengguna tidak ada. */
  changePassword(userId: string, passwordHash: string, now: Date): Promise<boolean>
  /** Pemeriksaan murah (tanpa mengubah apa pun): kode ada, belum dicabut, belum kedaluwarsa, masih ada sisa pakai. */
  inviteUsable(codeHash: string, now: Date): Promise<boolean>
  /**
   * Satu transaksi: pakai satu jatah kode, buat studio, buat pengguna. Jatah dipakai lewat satu UPDATE bersyarat,
   * jadi kode sekali pakai tidak bisa dipakai dua pendaftar bersamaan. Bila email sudah ada, semuanya dibatalkan
   * dan jatah kode tidak berkurang.
   */
  registerWithInvite(input: RegisterWithInvite): Promise<RegisterResult>
  /**
   * Daftar terbuka: buat studio dan pengguna (tanpa kata sandi, terkunci ke identitas Google) dalam satu transaksi,
   * mencatat waktu persetujuan ketentuan. Bila email atau identitas Google sudah ada, semuanya dibatalkan ('taken').
   */
  registerWithGoogle(input: RegisterWithGoogle): Promise<RegisterGoogleResult>
}
