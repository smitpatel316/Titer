#!/usr/bin/env bash
# Build the Titer Linux AppImage on Hatch. Run from the repo root:
#   ./scripts/build-linux-appimage.sh [OUT_DIR]
#
# Why this script exists (learned 2026-11-15): there was no repo command
# that builds the AppImage end to end. The v1.3.0 release lane ran
# `./scripts/build-webr-repo.sh` + `npx tauri build --bundles appimage`
# by hand and its attempt 2 failed with
#   resource path `binaries/titer-stdio-bridge-x86_64-unknown-linux-gnu`
#   doesn't exist
# because nothing had staged the stdio-bridge sidecar first — the same
# stale/missing-bridge gap as the Mac DMG path (build-mac-dmg.sh never
# rebuilt it either, and the 7fbeab7 batch build shipped a stale bridge
# that gets HTTP 400 from the in-app MCP server). This script stages the
# bridge from current source before every tauri build, exactly like the
# Mac script does, and fails hard if staging is missing.
#
# OUT_DIR (optional): if given, the built AppImage is copied there with a
# .sha256 alongside. Otherwise the AppImage stays under
# src-tauri/target/release/bundle/appimage/ and this script prints its
# path + sha256.
#
# Notes:
# - Tauri's own bundling usually succeeds now (v1.3.0 attempt 4); the
#   manual linuxdeploy fallback below is for when it doesn't. It needs
#   `linuxdeploy` on PATH (the v1.3.0 lane used the one from the Tauri
#   cache / /usr/local/bin).
# - Caller sets TMPDIR to a lane-specific dir under ~/workspace (never
#   /tmp — fills, gets wiped) and CARGO_BUILD_JOBS=1 if the box is
#   memory-tight; this script defaults JOBS=1 unless already set.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

OUT_DIR="${1:-}"
VERSION="$(node -p "require('./package.json').version")"
export PATH="$HOME/.cargo/bin:$PATH"
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-1}"

# The vendored R package repo (plan 00) ships inside the app bundle; build
# it first so the AppImage is offline-capable. Skips downloads on disk.
./scripts/build-webr-repo.sh

# stdio-bridge sidecar (2026-11-15): Tauri's externalBin bundles whatever
# binary sits in src-tauri/binaries/ (gitignored, never rebuilt by
# `tauri build`). A stale bridge cannot talk to the in-app MCP server
# (missing MCP-Protocol-Version/Accept headers -> HTTP 400). Rebuild
# from current source before every tauri build, and fail hard if the
# staged binary for the host triple is missing.
./scripts/build-stdio-bridge.sh
HOST_TRIPLE="$(rustc --print host-tuple)"
[ -f "src-tauri/binaries/titer-stdio-bridge-$HOST_TRIPLE" ] || { echo "ERROR: stdio-bridge for $HOST_TRIPLE not staged" >&2; exit 1; }
ls -lh "src-tauri/binaries/titer-stdio-bridge-$HOST_TRIPLE"

# Freshness stamp (B-8, same guard as build-mac-dmg.sh): record the build
# start and only trust an AppImage newer than it. A failed tauri build used
# to fall through to `ls -t` and copy out a previous run's stale AppImage
# as this run's artifact, exiting 0.
# Sweep 105: the stamp lives under the repo, not /tmp — /tmp gets wiped
# mid-session here, and `[ A -nt B ]` is true when B is gone, so a wiped
# stamp would make every freshness check pass vacuously. The EXIT trap
# removes it on every exit path.
STAMP="$(mktemp "$ROOT/.titer-appimage-start.XXXXXX")"
trap 'rm -f "$STAMP"' EXIT
echo "=== tauri build --bundles appimage ==="
TAURI_EXIT=0
npx tauri build --bundles appimage || TAURI_EXIT=$?

BUNDLE_DIR="$ROOT/src-tauri/target/release/bundle/appimage"
BUILT="$(ls -t "$BUNDLE_DIR"/*.AppImage 2>/dev/null | head -1 || true)"
if [ -n "$BUILT" ] && [ ! "$BUILT" -nt "$STAMP" ]; then
  echo "=== ignoring stale AppImage $BUILT (older than this build's start) ==="
  # Sweep 105: do not delete the stale artifact — a failed build must not
  # destroy the previous good AppImage. Clearing BUILT is enough to force
  # the fallback below.
  BUILT=""
fi
if [ -z "$BUILT" ]; then
  echo "=== tauri bundling produced no AppImage — manual linuxdeploy fallback ==="
  # Sweep 105: newest AppDir first, and it must be newer than this run's
  # start — the old alphabetical pick could hand linuxdeploy a stale
  # AppDir from a previous run, which then wrote a fresh-looking
  # AppImage from stale content and passed the check below.
  APPDIR="$(ls -dt "$BUNDLE_DIR"/*.AppDir 2>/dev/null | head -1 || true)"
  [ -n "$APPDIR" ] || { echo "ERROR: no AppDir under $BUNDLE_DIR" >&2; ls -la "$BUNDLE_DIR" >&2 || true; exit 1; }
  [ "$APPDIR" -nt "$STAMP" ] || { echo "ERROR: newest AppDir $APPDIR is stale (older than this build's start) — refusing to package it" >&2; exit 1; }
  command -v linuxdeploy >/dev/null || { echo "ERROR: linuxdeploy not on PATH (needed for the manual fallback)" >&2; exit 1; }
  ( cd "$BUNDLE_DIR" && linuxdeploy --appdir "$APPDIR" --plugin gtk --plugin gstreamer --output appimage )
  BUILT="$(ls -t "$BUNDLE_DIR"/*.AppImage 2>/dev/null | head -1 || true)"
  [ -n "$BUILT" ] || { echo "ERROR: manual linuxdeploy produced no AppImage" >&2; exit 1; }
fi

# Never accept a stale AppImage (B-8): whichever path produced it, it must
# be newer than this run's build start. (The fallback above only runs when
# no fresh AppImage exists, and linuxdeploy just wrote its output, so a
# stale pick here means the fallback silently produced nothing new.)
[ "$BUILT" -nt "$STAMP" ] || { echo "ERROR: AppImage $BUILT is stale (older than this build's start; tauri exit $TAURI_EXIT) — refusing to stage it" >&2; rm -f "$STAMP"; exit 1; }
rm -f "$STAMP"

# Integrity guard (2.15.11 shipped a 40 MB AppImage whose squashfs
# superblock declared 227.7 MB used — a truncated artifact that
# cannot even extract; the healthy size is ~228 MB with the vendored
# webr-repo and the bundled WebKit/GTK libraries). Refuse to stage
# an AppImage whose squashfs image does not fit inside the file, or
# that is implausibly small for the content it must carry.
python3 - "$BUILT" <<'PYEOF'
import struct, subprocess, sys
path = sys.argv[1]
data = open(path, "rb").read()
try:
    offset = int(subprocess.check_output([path, "--appimage-offset"]))
except Exception:
    # Fall back to scanning for the squashfs magic.
    offset = data.find(b"hsqs")
if offset < 0 or data[offset:offset + 4] != b"hsqs":
    sys.exit(f"ERROR: {path} has no squashfs image — refusing to stage it")
used = struct.unpack("<Q", data[offset + 40:offset + 48])[0]
if offset + used > len(data):
    sys.exit(
        f"ERROR: {path} is truncated: squashfs declares {used} bytes "
        f"at offset {offset} but the file is {len(data)} bytes — refusing to stage it"
    )
if len(data) < 100_000_000:
    sys.exit(
        f"ERROR: {path} is only {len(data)} bytes — the vendored webr-repo "
        "and bundled libraries make a healthy AppImage ~228 MB; refusing to stage it"
    )
print(f"AppImage integrity OK: {len(data)} bytes, squashfs {used} bytes at {offset}")
PYEOF

echo "=== AppImage: $BUILT ==="
ls -lh "$BUILT"
SHA="$(sha256sum "$BUILT" | cut -d' ' -f1)"
echo "sha256: $SHA"
file "$BUILT" || true

if [ -n "$OUT_DIR" ]; then
  mkdir -p "$OUT_DIR"
  ARTIFACT="$OUT_DIR/Titer-${VERSION}-linux.AppImage"
  cp "$BUILT" "$ARTIFACT"
  chmod +x "$ARTIFACT"
  ( cd "$OUT_DIR" && sha256sum "Titer-${VERSION}-linux.AppImage" > "Titer-${VERSION}-linux.AppImage.sha256" )
  ( cd "$OUT_DIR" && sha256sum -c "Titer-${VERSION}-linux.AppImage.sha256" )
  echo "staged: $ARTIFACT"
fi
