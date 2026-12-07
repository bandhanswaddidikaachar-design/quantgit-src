#!/usr/bin/env bash
# Install a QuantGit release binary on the VM, with automatic rollback.
#
#   sudo ops/deploy-binary.sh --tag quantgit-v28.4.0-1 --sha256 <reviewed sha256> [--dry-run]
#   sudo ops/deploy-binary.sh --file ./quantgit-28.4.0-linux-amd64 --sha256 <reviewed sha256>
#
# --sha256 is the hash approved in review and is always checked. With --tag the
# download must also match the release .sha256 file; with --file the .sha256 file
# next to it is checked only if present. --tag needs `gh` logged in (or GH_TOKEN
# set); the VM has no gh, so use --file there.
#
# Steps: download -> verify sha256 -> check ELF and version -> back up the current
# binary -> atomic swap -> restart -> health check. If the restart or the health
# check fails, the backup is moved back, the service restarted and checked again.
#
# The new binary must report the same version as the running one unless
# --allow-version-change is given, because a newer Gitea may migrate the database
# on start and the old binary cannot be rolled back onto a migrated database.
set -euo pipefail

REPO="${REPO:-quantrinitylab/quantgit}"
TARGET="${TARGET:-/usr/local/bin/gitea}"
SERVICE="${SERVICE:-gitea}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/healthz}"
HOME_URL="${HOME_URL:-http://127.0.0.1:3000/}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-90}"
BRANDING_RE='Powered by Gitea|docs\.gitea\.com|about\.gitea\.com|gitea\.dev'

tag="" file="" want_sha="" dry_run=0 allow_version_change=0

die() { echo "deploy-binary: ERROR: $*" >&2; exit 1; }
log() { echo "deploy-binary: $*"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --tag) tag="${2:-}"; shift 2 ;;
    --file) file="${2:-}"; shift 2 ;;
    --sha256) want_sha="${2:-}"; shift 2 ;;
    --dry-run) dry_run=1; shift ;;
    --allow-version-change) allow_version_change=1; shift ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done

[ -n "$want_sha" ] || die "--sha256 <reviewed hash> is required"
[[ "$want_sha" =~ ^[0-9a-f]{64}$ ]] || die "--sha256 must be 64 lowercase hex characters"
if [ -n "$tag" ] && [ -n "$file" ]; then die "use --tag or --file, not both"; fi
[ -n "$tag" ] || [ -n "$file" ] || die "--tag or --file is required"
version=""
if [ -n "$tag" ]; then
  [[ "$tag" =~ ^quantgit-v([0-9]+\.[0-9]+\.[0-9]+)-[0-9]+$ ]] || die "tag must look like quantgit-v28.4.0-1"
  version="${BASH_REMATCH[1]}"
fi
[ "$(id -u)" -eq 0 ] || [ "$dry_run" -eq 1 ] || die "run as root (or use --dry-run)"
for cmd in sha256sum curl systemctl install mktemp; do
  command -v "$cmd" >/dev/null || die "missing command: $cmd"
done
[ -x "$TARGET" ] || die "current binary not found: $TARGET"

# One deploy at a time.
if command -v flock >/dev/null; then
  lockfile=/run/quantgit-deploy.lock
  [ -w /run ] || lockfile=/tmp/quantgit-deploy.lock
  exec 9>"$lockfile"
  flock -n 9 || die "another deploy is running"
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# 1. Fetch.
if [ -n "$tag" ]; then
  command -v gh >/dev/null || die "--tag needs the gh CLI; copy the files over and use --file instead"
  asset="quantgit-${version}-linux-amd64"
  log "downloading $asset from $REPO release $tag"
  gh release download "$tag" --repo "$REPO" --dir "$work" --pattern "$asset" --pattern "$asset.sha256" \
    || die "download failed"
  new="$work/$asset"
  (cd "$work" && sha256sum -c --strict "$asset.sha256") || die "checksum does not match the release .sha256 file"
else
  [ -f "$file" ] || die "file not found: $file"
  asset="$(basename "$file")"
  new="$work/$asset"
  cp "$file" "$new"
  if [ -f "$file.sha256" ]; then
    cp "$file.sha256" "$work/"
    (cd "$work" && sha256sum -c --strict "$asset.sha256") || die "checksum does not match $file.sha256"
  fi
fi

# 2. Verify against the reviewed hash.
got_sha="$(sha256sum "$new" | cut -d' ' -f1)"
[ "$got_sha" = "$want_sha" ] || die "sha256 $got_sha does not match the reviewed hash $want_sha"
log "sha256 ok: $got_sha"

# 3. Sanity-check the binary before touching the service. Read the ELF header
# bytes directly: `file` is not installed on the VM.
# Bytes 0-3 magic, 4 = 2 (64-bit), 5 = 1 (little-endian), 18-19 = 3e 00 (x86-64).
elf_hdr="$(od -An -tx1 -N20 "$new" | tr -d ' \n')"
[[ "$elf_hdr" =~ ^7f454c460201.{24}3e00$ ]] || die "not a linux x86-64 ELF binary"
chmod 0755 "$new"
new_ver="$("$new" --version 2>/dev/null | sed -n 's/.* version \([^ ]*\) .*/\1/p')"
cur_ver="$("$TARGET" --version 2>/dev/null | sed -n 's/.* version \([^ ]*\) .*/\1/p')"
[ -n "$new_ver" ] || die "new binary did not report a version"
log "current $cur_ver, new $new_ver"
if [ "$new_ver" != "$cur_ver" ] && [ "$allow_version_change" -ne 1 ]; then
  die "version change $cur_ver -> $new_ver needs --allow-version-change and a database backup"
fi
cur_sha="$(sha256sum "$TARGET" | cut -d' ' -f1)"
if [ "$cur_sha" = "$got_sha" ]; then log "already installed, nothing to do"; exit 0; fi

if [ "$dry_run" -eq 1 ]; then
  log "dry run: verified $asset, would replace $TARGET ($cur_sha)"
  exit 0
fi

health_ok() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT))
  while [ $SECONDS -lt $deadline ]; do
    if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
      if curl -fsS --max-time 10 "$HOME_URL" -o "$work/home.html" 2>/dev/null; then
        if grep -Eq "$BRANDING_RE" "$work/home.html"; then
          echo "deploy-binary: upstream branding found on $HOME_URL" >&2
          return 1
        fi
        return 0
      fi
    fi
    sleep 3
  done
  echo "deploy-binary: health check timed out after ${HEALTH_TIMEOUT}s" >&2
  return 1
}

# 4. Back up and swap. Both renames are within one directory, so each is atomic.
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="$TARGET.bak-$stamp"
cp -p "$TARGET" "$backup"
log "backup: $backup ($cur_sha)"
if ! install -m 0755 -o root -g root "$new" "$TARGET.new"; then
  rm -f "$TARGET.new"
  die "install to $TARGET.new failed; $TARGET is unchanged"
fi

rollback() {
  trap - INT TERM HUP
  log "ROLLING BACK to $backup"
  install -m 0755 -o root -g root "$backup" "$TARGET.rollback"
  mv -f "$TARGET.rollback" "$TARGET"
  if systemctl restart "$SERVICE" && health_ok; then
    die "deploy failed; rolled back to $cur_sha and the service is healthy"
  fi
  systemctl --no-pager status "$SERVICE" >&2 || true
  die "deploy failed AND rollback health check failed; manual action needed (backup: $backup)"
}

# From the swap until the health check passes, a lost SSH session or Ctrl-C
# rolls back instead of leaving an unverified binary installed. Run the real
# deploy under `systemd-run --wait --pty` or nohup so it survives a disconnect.
trap 'echo "deploy-binary: interrupted" >&2; rollback' INT TERM HUP
mv -f "$TARGET.new" "$TARGET"
log "installed $TARGET ($got_sha)"

# 5. Restart and check.
if ! systemctl restart "$SERVICE"; then
  journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
  rollback
fi
if ! health_ok; then
  journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
  rollback
fi
trap - INT TERM HUP

log "deployed $asset ($got_sha), service healthy; previous binary kept at $backup"
