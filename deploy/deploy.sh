#!/usr/bin/env bash
# Deploy API Memora di server. Dipanggil CI lewat SSH dengan kunci terbatas, bukan dijalankan manual:
#   ~/.ssh/authorized_keys:  restrict,command="/home/ubuntu/memora/deploy.sh" ssh-ed25519 AAAA... memora-ci
#   CI:                      docker save memora-api:latest | gzip | ssh -i KUNCI ubuntu@SERVER
#
# stdin   = image (docker save | gzip). Perintah yang dikirim klien SSH diabaikan sepenuhnya.
# Urutan  = kunci -> simpan stdin -> validasi nama image -> muat -> jalankan -> tunggu sehat
#           -> bila gagal, kembali ke image sebelumnya (tag :latest dipulihkan, yang gagal jadi :failed).
# Berkas ini sengaja tidak bisa diubah lewat kunci CI: kunci hanya bisa menjalankannya, bukan menulis ke server.
# Kode keluar 0 = sehat dan berjalan, 1 = gagal (sudah dikembalikan bila ada image sebelumnya).
set -euo pipefail

DIR="${MEMORA_DIR:-$HOME/memora}"
IMAGE="${MEMORA_IMAGE:-memora-api}"
SERVICE="${MEMORA_SERVICE:-memora-api}"
TIMEOUT="${MEMORA_HEALTH_TIMEOUT:-120}"
MAX_BYTES="${MEMORA_MAX_BYTES:-838860800}" # 800 MiB; image API sekitar puluhan MB terkompresi

log() { printf '[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; }
die() { log "GAGAL: $*"; exit 1; }
mask() { sed -E 's#postgres(ql)?://[^ ]+#postgresql://***#g'; }
id_of() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
short() { local v="${1#sha256:}"; echo "${v:0:12}"; }

[ -d "$DIR" ] || die "folder $DIR tidak ada"
cd "$DIR"
[ -f docker-compose.yml ] || die "tidak ada docker-compose.yml di $DIR"
[ -t 0 ] && die "stdin harus berisi image (docker save | gzip)"

# --- kunci: satu deploy pada satu waktu ---
LOCK="$DIR/.deploy.lock"
INCOMING="$DIR/.incoming.tar.gz"
acquire_lock() {
  if mkdir "$LOCK" 2>/dev/null; then echo $$ >"$LOCK/pid"; return 0; fi
  local old
  old=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$old" ] && kill -0 "$old" 2>/dev/null; then return 1; fi
  rm -rf "$LOCK" # kunci basi (proses sebelumnya mati mendadak)
  mkdir "$LOCK" 2>/dev/null && echo $$ >"$LOCK/pid"
}
acquire_lock || die "deploy lain sedang berjalan"
trap 'rm -rf "$LOCK" "$INCOMING"' EXIT

# --- simpan stdin ke berkas dulu, supaya bisa diperiksa sebelum menyentuh Docker ---
umask 077
head -c "$MAX_BYTES" >"$INCOMING" || true
SIZE=$(wc -c <"$INCOMING" | tr -d ' ')
[ "$SIZE" -gt 0 ] || die "stdin kosong"
[ "$SIZE" -lt "$MAX_BYTES" ] || die "image lebih besar dari batas ($MAX_BYTES byte)"
log "image diterima: $SIZE byte"

# --- validasi: tar hanya boleh memuat nama $IMAGE:<tag> dan harus ada :latest ---
# docker load memasang SEMUA nama di dalam tar. Tanpa pemeriksaan ini, pemegang kunci bisa menimpa tag image lain
# di server bersama ini (misalnya proxy atau aplikasi lain). Gagal tertutup bila tar tidak terbaca.
python3 - "$INCOMING" "$IMAGE" <<'PY' || die "isi image ditolak (lihat pesan di atas)"
import json, re, sys, tarfile

path, image = sys.argv[1], sys.argv[2]
tag = r'[A-Za-z0-9_][A-Za-z0-9._-]{0,127}'
full_re = re.compile(r'^(?:docker\.io/(?:library/)?)?' + re.escape(image) + r':(' + tag + r')$')
bare_re = re.compile(r'^' + tag + r'$')


def fail(msg):
    print('DITOLAK: ' + msg, file=sys.stderr)
    sys.exit(2)


refs = []  # (nama, boleh_hanya_tag)
try:
    with tarfile.open(path, 'r:*') as t:
        names = t.getnames()
        if len(names) != len(set(names)):
            fail('anggota tar ganda')

        def read_json(name):
            f = t.extractfile(name)
            if f is None:
                fail(name + ' bukan berkas biasa')
            raw = f.read((1 << 20) + 1)
            if len(raw) > (1 << 20):
                fail(name + ' terlalu besar')
            return json.loads(raw)

        if 'manifest.json' in names:
            for m in read_json('manifest.json'):
                for r in m.get('RepoTags') or []:
                    refs.append((r, False))
        if 'repositories' in names:
            for repo, tags in read_json('repositories').items():
                for tg in tags:
                    refs.append((repo + ':' + tg, False))
        if 'index.json' in names:
            for m in read_json('index.json').get('manifests', []):
                a = m.get('annotations') or {}
                if 'io.containerd.image.name' in a:
                    refs.append((a['io.containerd.image.name'], False))
                if 'org.opencontainers.image.ref.name' in a:
                    refs.append((a['org.opencontainers.image.ref.name'], True))
except SystemExit:
    raise
except Exception as e:  # tar rusak, JSON aneh, tipe tak terduga: semuanya ditolak
    fail('tar tidak bisa dibaca (' + type(e).__name__ + ')')

bad = [r for r, bare_ok in refs if not (full_re.match(r) or (bare_ok and bare_re.match(r)))]
if bad:
    fail('nama di luar ' + image + ': ' + ', '.join(bad[:3]))
has_latest = any(
    (full_re.match(r) and full_re.match(r).group(1) == 'latest') or (bare_ok and r == 'latest')
    for r, bare_ok in refs
)
if not has_latest:
    fail('tidak ada ' + image + ':latest di dalam image')
PY

# --- catat keadaan sekarang, lalu muat ---
OLD_LATEST=$(id_of "$IMAGE:latest")
OLD_PREV=$(id_of "$IMAGE:prev")
log "memuat image"
docker load -i "$INCOMING" >&2 || die "docker load gagal; tidak ada yang berubah"
NEW=$(id_of "$IMAGE:latest")
[ -n "$NEW" ] || die "setelah dimuat, $IMAGE:latest tidak ada"
if [ -n "$OLD_LATEST" ] && [ "$OLD_LATEST" != "$NEW" ]; then
  docker tag "$OLD_LATEST" "$IMAGE:prev" # :latest sudah menunjuk yang baru; yang lama disimpan sebagai :prev
fi

wait_healthy() { # $1 = ID image yang harus dijalankan kontainer
  local want="$1" cid img st rc i
  for ((i = 0; i < TIMEOUT; i++)); do
    cid=$(docker compose ps -q "$SERVICE" 2>/dev/null | head -n1 || true)
    if [ -n "$cid" ]; then
      img=$(docker inspect -f '{{.Image}}' "$cid" 2>/dev/null || true)
      st=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid" 2>/dev/null || true)
      rc=$(docker inspect -f '{{.RestartCount}}' "$cid" 2>/dev/null || echo 0)
      if [ "$img" = "$want" ]; then
        [ "$st" = "healthy" ] && return 0
        [ "$st" = "none" ] && { log "kontainer tidak punya healthcheck"; return 1; }
        [ "$st" = "unhealthy" ] && return 1
        [ "${rc:-0}" -ge 2 ] && return 1 # restart berulang = crash loop
      fi
    fi
    sleep 1
  done
  return 1
}

log "menjalankan kontainer dengan image baru $(short "$NEW")"
OK=1
docker compose up -d --no-build >&2 || OK=0
if [ "$OK" = 1 ]; then wait_healthy "$NEW" || OK=0; fi

if [ "$OK" = 1 ]; then
  # bersih-bersih terbatas pada image milik sendiri; tidak menyentuh image aplikasi lain
  docker rmi "$IMAGE:failed" >/dev/null 2>&1 || true
  if [ -n "$OLD_PREV" ] && [ "$OLD_PREV" != "$NEW" ] && [ "$OLD_PREV" != "$OLD_LATEST" ]; then
    docker rmi "$OLD_PREV" >/dev/null 2>&1 || true
  fi
  log "OK: $(short "$NEW") sehat dan berjalan"
  echo "ok $(short "$NEW")"
  exit 0
fi

# --- gagal: simpan bukti, lalu kembali ---
log "image baru tidak sehat dalam ${TIMEOUT}s. Log terakhir:"
docker compose logs --tail 40 "$SERVICE" 2>&1 | mask >&2 || true
docker tag "$NEW" "$IMAGE:failed" || true
if [ -z "$OLD_LATEST" ]; then
  die "tidak ada image sebelumnya untuk dikembalikan; kontainer gagal dibiarkan untuk diperiksa"
fi
log "rollback ke $(short "$OLD_LATEST")"
docker tag "$OLD_LATEST" "$IMAGE:latest" # pulihkan, supaya deploy berikutnya tidak menganggap yang rusak sebagai :prev
if docker compose up -d --no-build >&2 && wait_healthy "$OLD_LATEST"; then
  die "image baru ditolak; versi sebelumnya ($(short "$OLD_LATEST")) berjalan kembali"
fi
die "rollback juga gagal; periksa server sekarang (docker compose ps, docker compose logs)"
