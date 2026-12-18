#!/usr/bin/env bash
# Linux half of the side-by-side QA (PLAN.md §6). SOURCE this file in an
# interactive shell — do not execute it end-to-end blindly:
#
#   source qa/side-by-side-v1/harness/run-linux-side-by-side.sh
#   sbs_stage /path/to/titer-binary 2026-11-12-launch [expected-sha256]
#   sbs_start_display 99                                # Xvfb (TCP + auth cookie)
#   sbs_launch                                          # launch the staged binary
#   sbs_screenshot shot.png                             # ffmpeg x11grab capture
#   # ... drive the CHECKS.md items one at a time, recording each result ...
#   sbs_stop
#
# Lessons baked in (PLAN.md §6, Nov 9-11): Xvfb listens on TCP with
# DISPLAY=127.0.0.1:<n> (/tmp gets wiped mid-session; the TCP display
# survives); cargo needs $HOME/.cargo/bin on PATH in non-login shells;
# TMPDIR is lane-specific under ~/workspace (never shared /tmp); a
# failed or stale build must never be launched — sbs_stage verifies the
# binary's path, size and SHA-256 and records them in the run manifest.
# Low#3: when the build lane supplies the expected SHA-256 (arg 3 or
# SBS_EXPECTED_SHA256), a mismatch refuses staging before any state is
# published; without it, staging proceeds with a loud recording-only
# warning. Low#4: the TCP display requires a per-run xauth cookie.
# Never `pkill -f` with a pattern that matches your own command line.

# Repo root, resolved from this file's location (qa/side-by-side-v1/harness/).
SBS_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/../../.." && pwd)"
SBS_RUN_NAME="${SBS_RUN_NAME:-}"
SBS_RUN_DIR="${SBS_RUN_DIR:-}"
SBS_BINARY="${SBS_BINARY:-}"
SBS_DISPLAY_NUM="${SBS_DISPLAY_NUM:-99}"
SBS_XVFB_PID="${SBS_XVFB_PID:-}"
SBS_APP_PID="${SBS_APP_PID:-}"
SBS_XAUTH="${SBS_XAUTH:-}"

export PATH="$HOME/.cargo/bin:$PATH"

sbs_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1;
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# sbs_stage <binary> <run-name> [expected-sha256]
# Verifies the binary, creates runs/<run-name>/, points TMPDIR at a
# lane-local dir under ~/workspace, and writes manifest.txt. Building
# is NOT this harness's job — a missing/stale binary stops the run.
# Low#3: an expected SHA-256 (arg 3 or $SBS_EXPECTED_SHA256) is enforced
# BEFORE any staging state is published; unset means recording-only.
sbs_stage() {
  local binary="${1:-$SBS_BINARY}" run_name="${2:-$SBS_RUN_NAME}"
  local expected_sha256="${3:-${SBS_EXPECTED_SHA256:-}}"
  if [ -z "$binary" ] || [ ! -x "$binary" ]; then
    echo "sbs_stage: no executable binary given (pass one or set SBS_BINARY)" >&2
    return 1
  fi
  if [ -z "$run_name" ]; then
    echo "sbs_stage: pass a run name, e.g. sbs_stage <binary> 2026-11-12-launch" >&2
    return 1
  fi
  # Resolve + hash the candidate in locals; publish the staging globals
  # only after validation, so a refused stage leaves any previously
  # staged run (SBS_BINARY/SBS_RUN_NAME/SBS_RUN_DIR together) intact.
  local candidate_binary actual_sha256
  candidate_binary="$(cd "$(dirname "$binary")" && pwd)/$(basename "$binary")"
  actual_sha256="$(sbs_sha256 "$candidate_binary")"
  if [ -n "$expected_sha256" ] && [ "$expected_sha256" != "$actual_sha256" ]; then
    echo "sbs_stage: sha256 mismatch (expected $expected_sha256, binary $actual_sha256); refusing to stage a stale or wrong binary" >&2
    return 1
  fi
  if [ -z "$expected_sha256" ]; then
    echo "sbs_stage: no expected sha256 supplied (arg 3 or SBS_EXPECTED_SHA256); recording provenance only — a stale binary is NOT rejected" >&2
  fi
  SBS_RUN_NAME="$run_name"
  SBS_BINARY="$candidate_binary"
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
    echo "sha256: $actual_sha256"
    echo "expected_sha256: ${expected_sha256:-none-supplied}"
  } > "$SBS_RUN_DIR/manifest.txt"
  echo "staged: $SBS_RUN_DIR (manifest.txt written; TMPDIR=$TMPDIR)"
}

# sbs_start_display [display-number]
# Low#4: TCP display with a per-run xauth cookie (never access-control-off).
# The cookie gates remote clients; DISPLAY stays loopback for local ones.
# Missing xauth fails closed instead of silently exposing the display.
sbs_start_display() {
  SBS_DISPLAY_NUM="${1:-$SBS_DISPLAY_NUM}"
  if ! command -v Xvfb >/dev/null 2>&1; then
    echo "sbs_start_display: Xvfb not found — run scripts/setup-linux.sh first" >&2
    return 1
  fi
  if ! command -v xauth >/dev/null 2>&1 || ! command -v mcookie >/dev/null 2>&1; then
    echo "sbs_start_display: xauth/mcookie not found — refusing unauthenticated display; install xauth (x11-xauth) + mcookie (x11-utils) first" >&2
    return 1
  fi
  # Per-start unique cookie path (shell PID + RANDOM): a second start
  # under the same account/display must never rm another run's cookie.
  # The cookie is generated locally (mcookie + xauth add) — `xauth
  # generate` contacts the target server, which does not exist yet on a
  # fresh display, so it would fail before Xvfb could ever start.
  SBS_XAUTH="$HOME/workspace/sbs-xauth-$SBS_DISPLAY_NUM-$$-$RANDOM"
  mkdir -p "$(dirname "$SBS_XAUTH")"
  rm -f "$SBS_XAUTH"
  if ! xauth -f "$SBS_XAUTH" add ":$SBS_DISPLAY_NUM" . "$(mcookie)" >/dev/null 2>&1; then
    echo "sbs_start_display: xauth cookie creation failed; refusing to start display" >&2
    return 1
  fi
  chmod 600 "$SBS_XAUTH"
  Xvfb ":$SBS_DISPLAY_NUM" -listen tcp -auth "$SBS_XAUTH" &
  SBS_XVFB_PID=$!
  export XAUTHORITY="$SBS_XAUTH"
  export DISPLAY="127.0.0.1:$SBS_DISPLAY_NUM"
  echo "Xvfb pid $SBS_XVFB_PID on DISPLAY=$DISPLAY (auth cookie: $SBS_XAUTH)"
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
  [ -n "$SBS_XAUTH" ] && rm -f "$SBS_XAUTH"
  SBS_APP_PID=""; SBS_XVFB_PID=""; SBS_XAUTH=""
  echo "stopped app and Xvfb"
}

# Executed (not sourced): refuse — sourcing keeps the PIDs/display in
# the caller's shell, which the one-check-at-a-time flow depends on.
if [ "${BASH_SOURCE[0]:-}" = "$0" ]; then
  echo "Source this harness:  source qa/side-by-side-v1/harness/run-linux-side-by-side.sh" >&2
  exit 2
fi
