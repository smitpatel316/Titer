#!/usr/bin/env bash
# Linux half of the side-by-side QA (PLAN.md §6). SOURCE this file in an
# interactive shell — do not execute it end-to-end blindly:
#
#   source qa/side-by-side-v1/harness/run-linux-side-by-side.sh
#   sbs_stage /path/to/titer-binary 2026-11-12-launch   # stage + manifest
#   sbs_start_display 99                                # Xvfb (TCP display)
#   sbs_launch                                          # launch the staged binary
#   sbs_screenshot shot.png                             # ffmpeg x11grab capture
#   # ... drive the CHECKS.md items one at a time, recording each result ...
#   sbs_stop
#
# Lessons baked in (PLAN.md §6, Nov 9-11): Xvfb listens on TCP with
# DISPLAY=127.0.0.1:<n> (/tmp gets wiped mid-session; the TCP display
# survives) behind a per-run Xauth cookie — never `-ac`; cargo needs
# $HOME/.cargo/bin on PATH in non-login shells; TMPDIR is lane-specific
# under ~/workspace (never shared /tmp); a failed or stale build must
# never be launched — sbs_stage records the binary's path, size and
# SHA-256 in the run manifest and refuses a mismatch against
# SBS_EXPECTED_SHA256 when the build lane supplies one (Low#3).
# Never `pkill -f` with a pattern that matches your own command line.

# Repo root, resolved from this file's location (qa/side-by-side-v1/harness/).
SBS_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/../../.." && pwd)"
SBS_RUN_NAME="${SBS_RUN_NAME:-}"
SBS_RUN_DIR="${SBS_RUN_DIR:-}"
SBS_BINARY="${SBS_BINARY:-}"
SBS_DISPLAY_NUM="${SBS_DISPLAY_NUM:-99}"
SBS_XVFB_PID="${SBS_XVFB_PID:-}"
SBS_APP_PID="${SBS_APP_PID:-}"

export PATH="$HOME/.cargo/bin:$PATH"

sbs_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1;
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# sbs_stage <binary> <run-name>
# Verifies the binary, creates runs/<run-name>/, points TMPDIR at a
# lane-local dir under ~/workspace, and writes manifest.txt. Building
# is NOT this harness's job — a missing/stale binary stops the run.
sbs_stage() {
  local binary="${1:-$SBS_BINARY}" run_name="${2:-$SBS_RUN_NAME}"
  if [ -z "$binary" ] || [ ! -x "$binary" ]; then
    echo "sbs_stage: no executable binary given (pass one or set SBS_BINARY)" >&2
    return 1
  fi
  if [ -z "$run_name" ]; then
    echo "sbs_stage: pass a run name, e.g. sbs_stage <binary> 2026-11-12-launch" >&2
    return 1
  fi
  SBS_RUN_NAME="$run_name"
  SBS_BINARY="$(cd "$(dirname "$binary")" && pwd)/$(basename "$binary")"
  # Low#3: provenance. Recording the binary's SHA-256 beside the current
  # git revision (below) never connected the two — an executable from an
  # earlier build staged cleanly and was launched as this revision. When
  # the build lane supplies SBS_EXPECTED_SHA256, a mismatch refuses the
  # stage before any run state is published; without it the stage is
  # loudly unverified, never silently trusted.
  local actual_sha expected_sha="${SBS_EXPECTED_SHA256:-}"
  actual_sha="$(sbs_sha256 "$SBS_BINARY")"
  if [ -n "$expected_sha" ]; then
    if [ "$actual_sha" != "$expected_sha" ]; then
      echo "sbs_stage: refusing stale binary — sha256 $actual_sha != expected $expected_sha ($SBS_BINARY)" >&2
      return 1
    fi
  else
    echo "SBS_STAGE_UNVERIFIED provenance: no SBS_EXPECTED_SHA256 supplied; sha256=$actual_sha is recorded, not checked" >&2
  fi
  SBS_RUN_DIR="$SBS_REPO_ROOT/qa/side-by-side-v1/runs/$run_name"
  mkdir -p "$SBS_RUN_DIR" "$HOME/workspace/sbs-$run_name-tmp"
  export TMPDIR="$HOME/workspace/sbs-$run_name-tmp"
  {
    echo "run: $run_name"
    echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "repo: $SBS_REPO_ROOT"
    echo "git: $(git -C "$SBS_REPO_ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
    echo "binary: $SBS_BINARY"
    echo "size: $(stat -c %s "$SBS_BINARY" 2>/dev/null || stat -f %z "$SBS_BINARY")"
    echo "sha256: $(sbs_sha256 "$SBS_BINARY")"
  } > "$SBS_RUN_DIR/manifest.txt"
  echo "staged: $SBS_RUN_DIR (manifest.txt written; TMPDIR=$TMPDIR)"
}

# sbs_start_display [display-number]
sbs_start_display() {
  SBS_DISPLAY_NUM="${1:-$SBS_DISPLAY_NUM}"
  if ! command -v Xvfb >/dev/null 2>&1; then
    echo "sbs_start_display: Xvfb not found — run scripts/setup-linux.sh first" >&2
    return 1
  fi
  # Low#4: the TCP display stays (the /tmp lesson above) but is no
  # longer unauthenticated — `-ac` accepted any host that could reach
  # the port, screen and input included. A per-display Xauth cookie
  # (mode 600, under ~/workspace beside the lane TMPDIRs) gates it;
  # clients in this shell (sbs_launch, ffmpeg screenshots) inherit
  # XAUTHORITY. Xvfb configuration TLS is out of scope for a loopback
  # QA display; the cookie is the authentication boundary.
  local cookie="$HOME/workspace/.sbs-xauth-$SBS_DISPLAY_NUM"
  if ! command -v xauth >/dev/null 2>&1 || ! command -v mcookie >/dev/null 2>&1; then
    echo "sbs_start_display: xauth/mcookie not found — refusing an unauthenticated TCP display (install xauth + x11-utils)" >&2
    return 1
  fi
  mkdir -p "$HOME/workspace"
  rm -f "$cookie"
  if ! xauth -f "$cookie" add ":$SBS_DISPLAY_NUM" . "$(mcookie)" >/dev/null 2>&1; then
    echo "sbs_start_display: could not create Xauth cookie at $cookie" >&2
    return 1
  fi
  chmod 600 "$cookie"
  Xvfb ":$SBS_DISPLAY_NUM" -listen tcp -auth "$cookie" &
  SBS_XVFB_PID=$!
  export XAUTHORITY="$cookie"
  export DISPLAY="127.0.0.1:$SBS_DISPLAY_NUM"
  echo "Xvfb pid $SBS_XVFB_PID on DISPLAY=$DISPLAY"
}

# sbs_launch — launches the staged binary on the TCP display.
sbs_launch() {
  if [ -z "$SBS_BINARY" ]; then echo "sbs_launch: run sbs_stage first" >&2; return 1; fi
  "$SBS_BINARY" >"$SBS_RUN_DIR/app.log" 2>&1 &
  SBS_APP_PID=$!
  echo "launched pid $SBS_APP_PID (log: $SBS_RUN_DIR/app.log)"
}

# sbs_screenshot <outfile.png>
sbs_screenshot() {
  local out="${1:?sbs_screenshot: pass an output .png path}"
  ffmpeg -y -f x11grab -i "127.0.0.1:$SBS_DISPLAY_NUM" -frames:v 1 "$out" >/dev/null 2>&1 \
    && echo "screenshot: $out" || { echo "sbs_screenshot: ffmpeg capture failed" >&2; return 1; }
}

sbs_stop() {
  [ -n "$SBS_APP_PID" ] && kill "$SBS_APP_PID" 2>/dev/null
  [ -n "$SBS_XVFB_PID" ] && kill "$SBS_XVFB_PID" 2>/dev/null
  SBS_APP_PID=""; SBS_XVFB_PID=""
  echo "stopped app and Xvfb"
}

# Executed (not sourced): refuse — sourcing keeps the PIDs/display in
# the caller's shell, which the one-check-at-a-time flow depends on.
if [ "${BASH_SOURCE[0]:-}" = "$0" ]; then
  echo "Source this harness:  source qa/side-by-side-v1/harness/run-linux-side-by-side.sh" >&2
  exit 2
fi
