# Deploy Memora

Satu lingkungan (produksi sekaligus staging) untuk demo. Nama di antarmuka masih "LensaFlow"; yang memakai nama Memora hanya domain dan nama kontainer.

```
Browser ── https://memora.bktech.id      ── Vercel (web statis, apps/web)
        └─ https://api.memora.bktech.id  ── edge-nginx ── kontainer memora-api (server Tencent)
                                                            ├─ Supabase Postgres (database)
                                                            └─ Supabase Storage (gambar, lewat S3)
```

Web dan API satu situs (`bktech.id`), jadi cookie sesi `SameSite=Lax` terkirim. Aturannya: API tidak boleh berpindah ke domain lain tanpa memindahkan web juga.

## 0. Cek dulu di server

```bash
uname -m                                   # x86_64 → build dengan --platform linux/amd64 (langkah 2)
docker exec edge-nginx nginx -v            # < 1.25.1: lihat catatan http2 di berkas nginx
docker inspect edge-nginx --format '{{json .NetworkSettings.Networks}}'   # nama jaringan Docker → EDGE_NETWORK
docker inspect edge-nginx --format '{{json .Mounts}}'                     # lokasi conf.d, letsencrypt, webroot
```

## 1. DNS (di pengelola DNS `bktech.id`)

| Nama | Jenis | Isi | Catatan |
|---|---|---|---|
| `api.memora` | A | IP publik server Tencent | **Hanya DNS (awan abu-abu) bila memakai Cloudflare.** Bila diproksikan, API melihat semua pengguna dari IP Cloudflare dan pembatas laju login dipakai bersama. |
| `memora` | CNAME | nilai yang ditampilkan Vercel saat menambah domain (langkah 6) | |

Firewall server: port 80 dan 443 terbuka.

## 2. Bangun image API di laptop dan kirim ke server

Server hanya punya sisa RAM kecil, jadi image dibangun di laptop.

```bash
cd platform
docker buildx build --platform linux/amd64 -t memora-api:latest -f apps/api/Dockerfile --load .
docker save memora-api:latest | gzip | ssh ubuntu@IP_SERVER 'gunzip | docker load'
```

## 3. Env produksi

Di laptop, buat `deploy/api.env` dari `apps/api/.env.local`. Skrip tidak mencetak nilai apa pun, membuat `JWT_SECRET` baru, dan mengisi `WEB_ORIGINS`, `COOKIE_SECURE`, `TRUST_PROXY`:

```bash
./deploy/make-api-env.sh
ssh ubuntu@IP_SERVER 'mkdir -p ~/memora'
scp deploy/api.env deploy/docker-compose.yml ubuntu@IP_SERVER:~/memora/
ssh ubuntu@IP_SERVER 'chmod 600 ~/memora/api.env'
```

Berkas `deploy/*.env` diabaikan git. Jangan kirim isinya ke chat atau commit.

## 4. Jalankan API di server

```bash
cd ~/memora
EDGE_NETWORK=NAMA_JARINGAN_EDGE docker compose up -d --no-build
docker compose logs --tail 20          # harus ada: gambar disimpan di S3 bucket "...", api di http://localhost:3000
docker inspect memora-api --format '{{.State.Health.Status}}'     # healthy
docker stats --no-stream memora-api    # pantau memori (batas 256 MB)
```

Port tidak dibuka ke host. Satu-satunya jalan masuk adalah edge-nginx lewat jaringan Docker.

## 5. nginx dan sertifikat

1. Salin `deploy/nginx/api.memora.bktech.id.conf` ke `conf.d` milik edge-nginx. Cocokkan jalur sertifikat dan webroot dengan situs lain di server.
2. Sertifikat belum ada, jadi **dua blok pertama dulu**: untuk sementara beri komentar blok `listen 443`, lalu `docker exec edge-nginx nginx -t && docker exec edge-nginx nginx -s reload`.
3. Minta sertifikat dengan cara yang sama seperti situs lain (perintah `certbot certonly --webroot -w /var/www/certbot -d api.memora.bktech.id` lewat kontainer `edge-certbot`).
4. Aktifkan lagi blok 443, lalu `nginx -t` dan reload.
5. Uji dari mana saja:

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

## Operasional

- **Log:** `docker compose logs -f --tail 100` di `~/memora`.
- **Update:** ulangi langkah 2, lalu `docker compose up -d --no-build`. Bila ada migrasi baru, jalankan dulu dari laptop: `pnpm --filter @lensaflow/api db:migrate`.
- **Rollback:** simpan tag lama (`docker tag memora-api:latest memora-api:prev` sebelum memuat yang baru), lalu `TAG=prev docker compose up -d --no-build`.
- **Akun baru:** dari laptop, `pnpm --filter @lensaflow/api user:create ...` (terhubung ke database yang sama).
- **Backup:** database di Supabase. Aktifkan backup di paketnya atau jadwalkan `pg_dump` sendiri. Gambar di bucket bisa dibuat ulang hanya dari Drive fotografer.
- **Batas:** satu replika saja. Pembatas laju, pekerja notifikasi, dan pemroses galeri berjalan di dalam proses dan menyimpan keadaan di memori.
