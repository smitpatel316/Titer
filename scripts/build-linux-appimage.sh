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
# Sweep 160: capture the guard's output so the sha256 it computes
# over the very bytes it validated (one read) is the $SHA staged
# and checksummed below — hashing the pathname again afterwards
# would bless whatever a swap put there between the two reads.
GUARD_OUT="$(python3 - "$BUILT" <<'PYEOF'
import hashlib, struct, subprocess, sys
path = sys.argv[1]
data = open(path, "rb").read()

def superblock_used(candidate):
    # Squashfs superblock (little-endian): magic at +0, inodes (u32) at
    # +4, block_size (u32) at +12, compression (u16) at +20, block_log
    # (u16) at +22, major/minor (u16 each) at +28/+30, bytes_used (u64)
    # at +40. Bounds-check before unpacking so a magic near EOF is a
    # clean refusal, not a struct.error traceback.
    if candidate < 0 or candidate + 48 > len(data):
        return None
    if data[candidate:candidate + 4] != b"hsqs":
        return None
    inodes = struct.unpack_from("<I", data, candidate + 4)[0]
    block_size = struct.unpack_from("<I", data, candidate + 12)[0]
    compression, block_log = struct.unpack_from("<HH", data, candidate + 20)
    major, minor = struct.unpack_from("<HH", data, candidate + 28)
    used = struct.unpack_from("<Q", data, candidate + 40)[0]
    if major != 4 or minor != 0 or inodes == 0:
        return None
    if not 4096 <= block_size <= 1048576 or block_size & (block_size - 1):
        return None
    if block_log != block_size.bit_length() - 1:
        return None
    # Compression ids: 1 gzip, 2 lzma, 3 lzo, 4 xz, 5 lz4, 6 zstd.
    if compression not in range(1, 7) or used < 96:
        return None
    return used

offset = used = None
try:
    reported = int(subprocess.check_output([path, "--appimage-offset"]))
except Exception:
    reported = None
if reported is not None:
    used = superblock_used(reported)
    if used is None:
        sys.exit(
            f"ERROR: {path} --appimage-offset {reported} does not point at "
            "a valid squashfs superblock — refusing to stage it"
        )
    offset = reported
else:
    # Fall back to scanning for the squashfs magic. The first b"hsqs"
    # may occur inside the ELF runtime, so keep scanning until an
    # occurrence carries a plausible superblock that fits in the file.
    truncated = None
    search_from = 0
    while True:
        candidate = data.find(b"hsqs", search_from)
        if candidate < 0:
            break
        candidate_used = superblock_used(candidate)
        if candidate_used is not None:
            if candidate + candidate_used <= len(data):
                offset, used = candidate, candidate_used
                break
            if truncated is None:
                truncated = (candidate, candidate_used)
        search_from = candidate + 1
    if offset is None and truncated is not None:
        # A plausible superblock that does not fit is the truncated
        # artifact this guard exists for — report it as such below.
        offset, used = truncated
if offset is None:
    sys.exit(f"ERROR: {path} has no squashfs image — refusing to stage it")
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
print(f"sha256:{hashlib.sha256(data).hexdigest()}")
PYEOF
)"
echo "$GUARD_OUT" | grep -v '^sha256:'
SHA="$(printf '%s\n' "$GUARD_OUT" | sed -n 's/^sha256://p' | tail -1)"
[ -n "$SHA" ] || { echo "ERROR: integrity guard produced no sha256 for $BUILT — refusing to stage it" >&2; exit 1; }

echo "=== AppImage: $BUILT ==="
ls -lh "$BUILT"
echo "sha256: $SHA"
file "$BUILT" || true

if [ -n "$OUT_DIR" ]; then
  mkdir -p "$OUT_DIR"
  ARTIFACT="$OUT_DIR/Titer-${VERSION}-linux.AppImage"
  # Sweep 160: stage through fresh temp files in OUT_DIR and rename
  # them over the destinations. Copying straight onto $ARTIFACT
  # (and redirecting onto its .sha256) followed a pre-existing
  # symlink/hardlink there — cp/chmod/hash all went through the
  # link, so the staged bytes landed in the link's target and the
  # checksum blessed them. A rename replaces the entry itself,
  # never its target, and the previous artifact stays intact until
  # the verified copy is ready to publish.
  # Sweep 161/162: refuse a directory at either destination
  # before publishing anything — `mv -f temp dir` moves the
  # temp INTO the directory and succeeds, so one destination
  # could publish while the other lands inside a directory and
  # the checksum check then fails: a partial publish. Sweep 162:
  # a symlink TO a directory is refused too — GNU mv treats it
  # as the target directory exactly like a real one (the sweep
  # 161 guard exempted symlinks on the mistaken theory that the
  # rename always replaces the link itself; without -T it does
  # not). A symlink to a regular file (or a dangling symlink) is
  # still replaced by the rename, never followed, per sweep 160.
  refuse_directory_destinations() {
    for DEST in "$ARTIFACT" "$ARTIFACT.sha256"; do
      if [ -d "$DEST" ]; then
        echo "ERROR: destination $DEST is a directory — refusing to stage into it" >&2
        exit 1
      fi
    done
  }
  refuse_directory_destinations
  # Sweep 161: arm the cleanup trap before the first mktemp —
  # if the second mktemp (or anything after) failed, the first
  # temp leaked because the trap was only set after both.
  STAGED_TMP=""
  SHA_TMP=""
  trap '[ -n "$STAGED_TMP" ] && rm -f "$STAGED_TMP"; [ -n "$SHA_TMP" ] && rm -f "$SHA_TMP"; true' EXIT
  STAGED_TMP="$(mktemp "$OUT_DIR/.Titer-${VERSION}-linux.AppImage.XXXXXX")"
  SHA_TMP="$(mktemp "$OUT_DIR/.Titer-${VERSION}-linux.AppImage.sha256.XXXXXX")"
  cp "$BUILT" "$STAGED_TMP"
  # mktemp creates 0600; the published artifact/checksum keep the
  # world-readable modes the direct copy used to produce.
  chmod 755 "$STAGED_TMP"
  chmod 644 "$SHA_TMP"
  # The .sha256 written below only proves the staged copy matches
  # itself; compare it against the built AppImage's hash first so a
  # truncated or corrupted copy cannot pass its own checksum.
  STAGED_SHA="$(sha256sum < "$STAGED_TMP" | cut -d' ' -f1)"
  if [ "$STAGED_SHA" != "$SHA" ]; then
    rm -f "$STAGED_TMP" "$SHA_TMP"
    echo "ERROR: staged AppImage $ARTIFACT sha256 $STAGED_SHA does not match built AppImage $BUILT sha256 $SHA — refusing to stage a corrupted copy" >&2
    exit 1
  fi
  # Sweep 160: the checksum file carries the verified $SHA itself,
  # not a third hash of the pathname — a swap between the staged
  # check above and a re-hash would otherwise be blessed by the
  # very file meant to detect it. sha256sum -c then re-verifies
  # the published artifact against that verified hash.
  printf '%s  %s\n' "$SHA" "Titer-${VERSION}-linux.AppImage" > "$SHA_TMP"
  # Sweep 162: re-check the destinations right before publishing.
  # The preflight above runs before the long cp+hash, so a
  # destination swapped for a directory (or a symlink to one)
  # in between would otherwise be caught only by the mv itself.
  # Residual TOCTOU, accepted: OUT_DIR is a local release staging
  # directory under the operator's control, so a hostile swap in
  # the remaining instant (or of the mktemp files themselves) is
  # out of scope. What the re-check + `mv -T` do guarantee is
  # that a directory destination can never silently absorb a
  # temp: -T (--no-target-directory, GNU coreutils — fine here,
  # this script only builds the Linux AppImage) makes mv treat
  # the destination as a plain file path, so it replaces a
  # symlink entry itself and fails loudly on a real directory
  # instead of moving the temp into it. If the second mv fails
  # after the first succeeded, sha256sum -c below fails loudly
  # on the stale checksum rather than blessing a partial publish.
  refuse_directory_destinations
  mv -f -T "$STAGED_TMP" "$ARTIFACT"
  mv -f -T "$SHA_TMP" "$ARTIFACT.sha256"
  ( cd "$OUT_DIR" && sha256sum -c "Titer-${VERSION}-linux.AppImage.sha256" )
  echo "staged: $ARTIFACT"
fi
