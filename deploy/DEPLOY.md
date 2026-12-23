# Deploy Memora

Satu lingkungan (produksi sekaligus staging) untuk demo. Nama produk: Memora.

```
Browser ── https://memora.bktech.id      ── Vercel (web statis, apps/web)
        └─ https://api.memora.bktech.id  ── edge-nginx-1 ── kontainer memora-api (server Tencent)
                                                            ├─ Supabase Postgres (database)
                                                            └─ Supabase Storage (gambar, lewat S3)
```

Web dan API satu situs (`bktech.id`), jadi cookie sesi `SameSite=Lax` terkirim. Aturannya: API tidak boleh berpindah ke domain lain tanpa memindahkan web juga.

## 0. Kondisi server (dicek 22 Des 2026)

- CPU `x86_64`, jadi image dibangun dengan `--platform linux/amd64`.
- Proxy bersama sudah ada: stack compose `~/edge` (kontainer `edge-nginx-1`, nginx 1.31.8, dan `edge-certbot-1`) yang melayani empat aplikasi lain. Situs baru **tidak** ditulis manual: dipasang dengan `~/edge/add-site.sh`, yang membuat berkas `sites/<domain>.conf` dari `site.conf.template`, meminta sertifikat Let's Encrypt, dan me-reload nginx.
- Jaringan Docker bersama bernama `edge` (sama dengan bawaan `EDGE_NETWORK` di compose kita).
- RAM tersedia sekitar 614 MB dari total 1967 MB, dan swap sudah terpakai sekitar 1 GB. Cukup untuk API (batas 256 MB), tapi pantau setelah jalan.
- Folder `bktech-api`, `fuwang-*`, `lms`, `mabarmin-backend`, dan `edge` milik aplikasi lain: jangan diubah. Memora hidup di `~/memora`.

Template `edge` yang relevan untuk kita:
- Menimpa `X-Forwarded-For` dengan `$remote_addr`, jadi API (yang membaca entri paling kanan dengan `TRUST_PROXY=true`) melihat IP klien yang benar. Ini sebabnya DNS **tidak boleh** lewat proksi Cloudflare.
- Membatasi per IP 30 permintaan/detik (burst 60) dan 50 koneksi, di semua jalur. Pembatas laju login ada di API sendiri.
- `client_max_body_size 1m`. Permintaan buat galeri (hingga 2000 foto) hanya sekitar 0,3 MB, jadi muat.

## 1. DNS (di pengelola DNS `bktech.id`)

| Nama | Jenis | Isi | Catatan |
|---|---|---|---|
| `api.memora` | A | IP publik server Tencent | **Hanya DNS (awan abu-abu) bila memakai Cloudflare.** Bila diproksikan, API melihat semua pengguna dari IP Cloudflare dan pembatas laju login dipakai bersama. |
| `memora` | CNAME | nilai yang ditampilkan Vercel saat menambah domain (langkah 6) | |

Firewall server: port 80 dan 443 terbuka.

## 2. Bangun image API di laptop dan kirim ke server

> Cara manual, dipakai untuk deploy pertama atau bila CI sedang bermasalah. Untuk pemakaian sehari-hari, deploy API otomatis lewat bagian 9.

Server hanya punya sisa RAM kecil, jadi image dibangun di laptop. Perintah `ssh` meminta passphrase kunci `tencent-vps-1`.

```bash
cd platform
docker buildx build --platform linux/amd64 -t memora-api:latest -f apps/api/Dockerfile --load .
docker save memora-api:latest | gzip | ssh tencent-vps-1 'gunzip | docker load'
```

## 3. Env produksi

Di laptop, buat `deploy/api.env` dari `apps/api/.env.local`. Skrip tidak mencetak nilai apa pun, membuat `JWT_SECRET` baru, dan mengisi `WEB_ORIGINS`, `COOKIE_SECURE`, `TRUST_PROXY`:

```bash
./deploy/make-api-env.sh
ssh tencent-vps-1 'mkdir -p ~/memora'
scp deploy/api.env deploy/docker-compose.yml tencent-vps-1:~/memora/
ssh tencent-vps-1 'chmod 600 ~/memora/api.env'
```

Berkas `deploy/*.env` diabaikan git. Jangan kirim isinya ke chat atau commit.

## 4. Jalankan API di server

```bash
cd ~/memora
docker compose up -d --no-build
docker compose logs --tail 20          # harus ada: gambar disimpan di S3 bucket "...", api di http://localhost:3000
docker inspect memora-api --format '{{.State.Health.Status}}'     # healthy
docker stats --no-stream memora-api    # pantau memori (batas 256 MB)
```

Port tidak dibuka ke host. Satu-satunya jalan masuk adalah `edge-nginx-1` lewat jaringan `edge`.

## 5. Pasang situs di edge dan minta sertifikat

Syarat: DNS `api.memora.bktech.id` sudah mengarah ke server (langkah 1, awan abu-abu bila Cloudflare) dan port 80/443 terbuka, karena Let's Encrypt memeriksa lewat port 80. API di langkah 4 tidak harus sudah jalan: upstream di-resolve per permintaan.

```bash
cd ~/edge
./add-site.sh api.memora.bktech.id memora-api:3000 EMAIL_KAMU
```

Skrip ini aman dijalankan ulang. Kalau permintaan sertifikat gagal, situs tetap melayani sertifikat sementara dan skrip keluar dengan pesan galat: periksa DNS dan port, lalu jalankan lagi. Skrip menyentuh proxy yang melayani aplikasi lain, jadi pastikan perintahnya persis di atas (domain, upstream, email).

Uji dari mana saja:

```bash
curl -s https://api.memora.bktech.id/health            # {"ok":true}
curl -s https://api.memora.bktech.id/health/db         # {"ok":true}
```

## 6. Web di Vercel

1. Import repo `bktech-sh/lensflow` di Vercel.
2. **Root Directory** `apps/web`. Biarkan opsi menyertakan berkas di luar root tetap aktif (agar `packages/shared` terbaca). **Node.js 22.x**.
3. Framework Vite. Install, build, dan output memakai bawaan (`pnpm build`, `dist`). `vercel.json` sudah mengurus rewrite SPA dan header.
4. Environment Variables (nilainya publik, tertanam saat build):
   - `VITE_API_URL=https://api.memora.bktech.id`
   - `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID`
5. Tambahkan domain `memora.bktech.id`, lalu isi catatan DNS yang diminta Vercel (langkah 1).
6. Mengganti env berarti build ulang (Redeploy).

## 7. Google Cloud Console (project `lensaflow-dev`)

- **Klien OAuth** → Authorized JavaScript origins: tambah `https://memora.bktech.id`.
- **API key Picker** → pembatasan Websites: tambah `https://memora.bktech.id/*`.
- **Audience → Test users:** semua email yang akan memberi izin Drive.
- Login Google dan Picker hanya jalan di alamat produksi. Alamat preview per-branch Vercel berubah-ubah dan Google tidak mendukung wildcard.

## 8. Uji asap

1. `https://memora.bktech.id/sign-in` terbuka, tombol Google tampil.
2. Login, lalu reload halaman: sesi tetap hidup (cookie refresh bekerja lintas subdomain).
3. Buat galeri dari Drive, tunggu **Siap**, lihat pratinjau.
4. Buka link klien `/s/<token>` di HP, pilih foto, kirim.
5. Hapus galeri uji, dan cek bucket kembali bersih.

## 9. CI/CD: deploy API otomatis dari GitHub Actions

Alur ([.github/workflows/ci.yml](../.github/workflows/ci.yml)): setiap PR dan push ke `main` menjalankan typecheck, tes, dan build. Push ke `main` yang menyentuh `apps/api`, `packages/shared`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, atau `.dockerignore` lanjut: bangun image `linux/amd64`, kirim ke server lewat SSH, jalankan `deploy.sh`, lalu cek `https://api.memora.bktech.id/health/db` dari luar. Perubahan yang hanya menyentuh web, dokumen, atau `deploy/` tidak men-deploy API. Web di Vercel tetap deploy sendiri. **Migrasi database tetap manual** (`pnpm --filter @memora/api db:migrate` dari laptop, sebelum push yang menambah kolom): `DATABASE_URL` sengaja tidak disimpan di GitHub.

**Yang dilakukan `deploy/deploy.sh` di server**
1. Mengunci (satu deploy pada satu waktu) dan menyimpan stdin ke berkas.
2. Memeriksa isi tar sebelum menyentuh Docker. Hanya nama `memora-api:<tag>` yang boleh ada, dan `:latest` wajib ada. `docker load` memasang semua nama di dalam tar, jadi tanpa ini pemegang kunci bisa menimpa tag image aplikasi lain di server bersama ini. Pemeriksaan gagal tertutup bila tar tidak terbaca.
3. Memuat image, menyimpan yang lama sebagai `:prev`, menjalankan `docker compose up -d --no-build`, lalu menunggu kontainer **sehat dan memakai image baru** (maksimal 120 detik; restart berulang dihitung gagal).
4. Bila tidak sehat: log terakhir dicetak (URL database disamarkan), image yang gagal disimpan sebagai `:failed`, `:latest` dipulihkan ke versi sebelumnya, kontainer dijalankan ulang, dan skrip keluar dengan kode 1 sehingga CI merah. Deploy tidak pernah meninggalkan server tanpa versi yang berjalan, selama ada versi sebelumnya.

**Batas keamanan.** Kunci CI di `authorized_keys` hanya bisa menjalankan `deploy.sh` (`restrict,command=...`): tanpa shell, tanpa perintah lain, tanpa menulis ke server. `deploy.sh` sendiri tidak bisa diubah lewat kunci itu, jadi mengubahnya selalu lewat `scp` dari laptopmu. Tetap berlaku: siapa pun yang bisa mendorong ke `main` atau mengubah workflow bisa men-deploy kode apa saja yang berjalan dengan rahasia produksi (`api.env`). Lindungi `main` (wajib PR dan tinjauan) bila tim bertambah.

### Pemasangan (sekali saja, dari laptop)

1. Buat kunci khusus deploy, tanpa passphrase karena dipakai mesin:

```bash
ssh-keygen -t ed25519 -N "" -C "memora-ci" -f ~/.ssh/memora-ci
```

2. Salin skrip ke server dan beri izin eksekusi:

```bash
scp ~/Documents/projects/lensaflow/platform/deploy/deploy.sh tencent-vps-1:~/memora/deploy.sh && ssh tencent-vps-1 'chmod 755 ~/memora/deploy.sh'
```

3. Pasang kunci terbatas di server (`ubuntu` adalah pengguna server; sesuaikan jalurnya bila beda):

```bash
{ echo; echo "restrict,command=\"/home/ubuntu/memora/deploy.sh\" $(cat ~/.ssh/memora-ci.pub)"; } | ssh tencent-vps-1 'cat >> ~/.ssh/authorized_keys'
```

4. Ambil kunci host server dan cocokkan sidik jarinya. Dua baris `SHA256:...` harus **sama persis**. Yang kedua dibaca lewat sesi SSH-mu yang sudah tepercaya:

```bash
ssh-keyscan -t ed25519 43.156.113.247 2>/dev/null > ~/.ssh/memora-ci.known_hosts && ssh-keygen -lf ~/.ssh/memora-ci.known_hosts
```

```bash
ssh tencent-vps-1 'ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub'
```

5. Uji kuncinya. Stdin sengaja kosong dan perintah `id` sengaja dikirim. Hasil yang benar: pesan `GAGAL: stdin kosong` dari `deploy.sh`, **bukan** keluaran `uid=...`. Itu membuktikan kunci terbatas dan perintah dari klien diabaikan:

```bash
: | ssh -T -i ~/.ssh/memora-ci -o IdentitiesOnly=yes -o UserKnownHostsFile=$HOME/.ssh/memora-ci.known_hosts -o StrictHostKeyChecking=yes ubuntu@43.156.113.247 id
```

6. Masukkan ke GitHub (nilainya tidak pernah tampil). Perintah `gh secret set` butuh akses admin ke repo; bila ditolak, lakukan lewat Settings > Secrets and variables > Actions:

```bash
gh secret set DEPLOY_SSH_KEY --repo bktech-sh/lensflow < ~/.ssh/memora-ci
```

```bash
gh secret set DEPLOY_KNOWN_HOSTS --repo bktech-sh/lensflow < ~/.ssh/memora-ci.known_hosts
```

```bash
gh variable set DEPLOY_HOST --repo bktech-sh/lensflow --body 43.156.113.247 && gh variable set DEPLOY_USER --repo bktech-sh/lensflow --body ubuntu
```

7. Setelah terunggah, hapus kunci privat dari laptop. Kunci bisa dibuat ulang kapan saja (ulangi langkah 1 sampai 6, dan hapus baris lama dari `authorized_keys`):

```bash
rm ~/.ssh/memora-ci
```

### Deploy ulang manual dan rollback

- **Deploy ulang tanpa perubahan kode:** tab Actions > CI > Run workflow (hanya di `main`).
- **Rollback otomatis** terjadi bila image baru tidak sehat. Untuk kembali ke versi sebelumnya secara manual setelah deploy yang tampak sehat tapi salah: `TAG=prev docker compose up -d --no-build` di `~/memora`. Tag `:prev` menyimpan satu versi ke belakang. Cara paling bersih: revert commit-nya di `main`, lalu biarkan CI men-deploy-nya.
- **Mengubah `deploy.sh` atau `docker-compose.yml`:** salin lewat `scp` seperti langkah 2. CI tidak menyentuh keduanya.
- **Mencabut akses CI:** hapus baris `memora-ci` dari `~/.ssh/authorized_keys` di server, dan hapus secret di GitHub.

## Operasional

- **Log:** `docker compose logs -f --tail 100` di `~/memora`. Log akses nginx (JSON) di `docker logs --tail 50 edge-nginx-1`.
- **Update:** `git push` ke `main` (CI men-deploy API, bagian 9). Bila ada migrasi baru, jalankan dulu dari laptop: `pnpm --filter @memora/api db:migrate`. Cara manual: langkah 2 lalu `docker compose up -d --no-build`.
- **Rollback:** otomatis bila deploy gagal sehat (bagian 9). Manual: `TAG=prev docker compose up -d --no-build`. Pada deploy manual, simpan tag lama dulu dengan `docker tag memora-api:latest memora-api:prev` sebelum memuat yang baru.
- **Akun baru, dua jalan** (keduanya dari laptop, terhubung ke database yang sama):
  - Admin membuat langsung: `pnpm --filter @memora/api user:create ...`.
  - Fotografer mendaftar sendiri di `/register` dengan akun Google, bila `OPEN_SIGNUP=true` (lihat di bawah).
- **Paket dan kuota studio** (batas ada di `packages/shared/src/plans.ts`): Gratis 3 galeri dan 300 foto, Pro 50 galeri dan 10.000 foto, Tanpa batas tidak dibatasi. Studio baru otomatis Gratis. Setelah pembayaran lewat WhatsApp, ubah dari laptop: `pnpm --filter @memora/api studio plan <slug> <free|pro|unlimited>`. `studio list` menampilkan paket, akun, galeri, dan foto tiap studio. Menurunkan paket tidak menghapus galeri yang ada, hanya menahan pembuatan galeri baru.
  - Migrasi `0003` (kolom `studios.plan`, bawaan `free`) juga wajib jalan sebelum API baru; semua studio yang sudah ada otomatis menjadi Gratis, jadi naikkan studio yang perlu dengan `studio plan`.
- **Link folder Drive publik (`DRIVE_API_KEY`).** Bawaan mati. Buat API key khusus server di Google Cloud (project yang sama): batasi API ke **Google Drive API** dan aplikasi ke **alamat IP server**. Tambahkan `DRIVE_API_KEY=...` di `~/memora/api.env`, lalu `cd ~/memora && docker compose up -d --force-recreate`. Jangan pakai key web (`VITE_GOOGLE_API_KEY`) dan jangan kirim key ke chat. **Migrasi `0005` (kolom `galleries.source_folder_id`) wajib jalan sebelum API baru dijalankan**, juga bila fiturnya tidak diaktifkan.
- **Backup:** database di Supabase. Aktifkan backup di paketnya atau jadwalkan `pg_dump` sendiri. Gambar di bucket bisa dibuat ulang hanya dari Drive fotografer.
- **Daftar terbuka lewat Google (`OPEN_SIGNUP`).** Bawaan mati: hanya akun buatan admin. Untuk membukanya, tambahkan `OPEN_SIGNUP=true` di `~/memora/api.env` di server, lalu `cd ~/memora && docker compose up -d --force-recreate`. Untuk menutup lagi (misalnya ada penyalahgunaan), ubah ke `false` atau hapus barisnya, lalu perintah yang sama. Yang daftar lewat Google mendapat studio baru berpaket Gratis dan waktu persetujuan ketentuan tercatat (`users.terms_accepted_at`, migrasi `0004`, wajib jalan sebelum API baru). Akun yang sudah ada tidak terpengaruh. Halaman `/terms` (draf dari saya) perlu kamu baca dan setujui isinya sebelum daftar terbuka dibuka.
- **Batas:** satu replika saja. Pembatas laju, pekerja notifikasi, dan pemroses galeri berjalan di dalam proses dan menyimpan keadaan di memori.
- **Email (`RESEND_API_KEY`, `EMAIL_FROM`).** Bawaan mati. Menyalakan notifikasi, daftar lewat email, dan "Lupa sandi". Di Resend: tambahkan domain `memora.bktech.id`, pasang record DNS yang diminta di pengelola DNS `bktech.id`, tunggu status Verified, lalu buat API key dengan izin kirim saja. Isi kedua baris di `~/memora/api.env` (mis. `EMAIL_FROM=Memora <noreply@memora.bktech.id>`) dan jalankan `docker compose up -d --force-recreate`. Tidak butuh migrasi.

## Dashboard admin (`/admin`)

Isi di `api.env`, lalu muat ulang container:

    ADMIN_EMAILS=email-admin@contoh.com
    STORAGE_QUOTA_GB=1

`ADMIN_EMAILS` kosong berarti `/api/admin` tidak ada sama sekali. Email boleh lebih dari satu, dipisah koma; akunnya harus sudah ada (masuk dengan Google, daftar lewat email, atau `pnpm --filter @memora/api user:create`). `STORAGE_QUOTA_GB` hanya untuk menampilkan sisa; sesuaikan dengan paket Supabase yang dipakai.
