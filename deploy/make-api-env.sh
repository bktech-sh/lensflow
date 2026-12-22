#!/usr/bin/env bash
# Membuat deploy/api.env (rahasia produksi) dari apps/api/.env.local. Tidak mencetak nilai apa pun.
#   - PORT, WEB_ORIGINS, COOKIE_SECURE, TRUST_PROXY, DATA_DIR, JWT_SECRET diganti nilai produksi
#   - JWT_SECRET dibuat baru, jadi token dari mesin pengembangan tidak berlaku di produksi
# Ubah tujuan lewat variabel: SRC=... OUT=... WEB_ORIGIN=https://...
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${SRC:-apps/api/.env.local}"
OUT="${OUT:-deploy/api.env}"
WEB_ORIGIN="${WEB_ORIGIN:-https://memora.bktech.id}"
[ -f "$SRC" ] || { echo "Tidak ada $SRC" >&2; exit 1; }

umask 077
{
  grep -v -E '^(PORT|WEB_ORIGINS|COOKIE_SECURE|TRUST_PROXY|DATA_DIR|JWT_SECRET)=' "$SRC" | grep -v -E '^[[:space:]]*(#|$)' || true
  printf 'JWT_SECRET=%s\n' "$(openssl rand -base64 48 | tr -d '\n=+/' | cut -c1-64)"
  printf 'PORT=3000\nWEB_ORIGINS=%s\nCOOKIE_SECURE=true\nTRUST_PROXY=true\n' "$WEB_ORIGIN"
} > "$OUT"

for k in DATABASE_URL JWT_SECRET S3_ENDPOINT S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY; do
  grep -q "^$k=." "$OUT" || { echo "KURANG: $k belum terisi di $SRC" >&2; rm -f "$OUT"; exit 1; }
done
if grep -q '^DATABASE_URL=.*\$' "$OUT"; then echo "PERINGATAN: DATABASE_URL memuat tanda \$; encode sebagai %24 agar tidak diinterpolasi Compose." >&2; fi
echo "Dibuat: $OUT ($(grep -c . "$OUT") baris)"
echo "Kunci : $(cut -d= -f1 "$OUT" | tr '\n' ' ')"
