#!/bin/bash
# REDUCED MAC CHECKLIST (Dec 16, 2026): Mac proof is native-only legs —
# DMG install/launch + coalition, in-place update, real native dialog
# presentation (seq-750 shape), keychain, session gate, identity
# migration, native menus/TCC/quit, CLI/Finder open, macOS-cfg cargo.
# Everything else gates headless: npm run test:e2e:headless
# (docs/headless-e2e.md). Seq 935 (Round 27): the 102 MCP cases have
# migrated headless (90 full + 1 batch-1 + 1 cargo-pinned + 5 partial
# halves; disposition in tests/plane27/e2e-headless.ts), so leg 7 now
# runs ONLY the residue subset via suite.py --only (native
# launch/quit/window cases + the Rust-queue/close halves of the
# partial cases). Legs 1-6 and the DMG leg stay: cargo proves the
# macOS cfg paths, Playwright leg 6 runs the headless batch.
# Titer Mac release gate — full leg: npm ci, cargo check/test, vite build,
# debug build, Playwright, GUI E2E MCP suite (wrapper .app + open), aarch64
# DMG + launch proof.
#
# Usage: scripts/mac-gate.sh <expected-sha> [worktree]
#   expected-sha: the staging-tip SHA the worktree must be at (required).
#   worktree: the gate worktree (default ~/titer-2025-gate; any name works,
#     but keep it OUT of the live dirs below).
# Runs detached on the Mac; master log <worktree>/../<basename>.log is NOT
# used — the log goes to $HOME/mac-gate.log; per-leg logs live in the
# worktree (same layout as the 2.0.24 cut).
# NEVER touches /Applications/Titer.app (Smit's live install) or any other
# worktree (~/e2e-2022-batch, ~/titer-2024-cut, ~/labforge-gate).
#
# BLOCKER-1 (2.0.25): the DEBUG binary loads its frontend from the Vite dev
# server (src-tauri/tauri.conf.json build.devUrl http://localhost:1420) — it
# does NOT fall back to dist. With nothing on :1420 the webviews fail their
# main load (-1004), every window stays black, no snapshot is ever
# published, and the suite fails 100/102. Step 7 starts the server and FAILS
# LOUDLY if it never answers; a suite run without it is a false RED, not a
# code verdict. (The 2.0.24 GUI leg passed only because a dev server was up;
# the 2.0.24 release-binary cut never needed one.)
set -u
export PATH="/opt/homebrew/bin:/Users/smitpatel/.cargo/bin:/usr/bin:/bin:/usr/sbin:/sbin"
EXPECT_SHA="${1:?usage: mac-gate.sh <expected-sha> [worktree]}"
WT="${2:-$HOME/titer-2025-gate}"
LOG="$HOME/mac-gate.log"
exec > "$LOG" 2>&1
echo "MAC-GATE-START $(date -u +%FT%TZ) worktree=$WT expect=$EXPECT_SHA"
which node npm npx cargo cc; node --version; cargo --version
df -h / | tail -1
ps aux | grep -F "/Applications/Titer.app" | grep -v grep | awk '{print "SMIT-TITER-BEFORE pid="$2}' || true
cd "$WT" || exit 99
git rev-parse HEAD
[ "$(git rev-parse HEAD)" = "$EXPECT_SHA" ] || { echo "HEAD MISMATCH — STOP"; exit 1; }
VERSION=$(node -p "require('./package.json').version" 2>/dev/null || echo "?")
echo "VERSION=$VERSION"
git status --porcelain | head -5; echo "STATUS_EXIT=$?"
# Sweep 137: a gate verdict names EXPECT_SHA, so tracked modifications
# in the worktree must stop the gate — building dirty source and
# reporting PASS for the clean SHA is a false verdict. Untracked files
# are exempt: the gate's own logs/wrapper/profile artifacts are
# untracked and legitimately survive between runs.
# Sweep 138: a failing git status must stop the gate too — empty
# output from a broken git read as "clean" before.
if ! DIRTY_TRACKED="$(git status --porcelain --untracked-files=no)"; then
  echo "GIT STATUS FAILED — STOP"
  exit 1
fi
if [ -n "$DIRTY_TRACKED" ]; then
  echo "DIRTY WORKTREE (tracked modifications) — STOP"
  git status --porcelain --untracked-files=no | head -20
  exit 1
fi

# B-9: leg failures must make the gate exit non-zero. Legs keep running so
# the log shows every verdict, but each leg's exit code is recorded in
# FAIL and the script exits 1 at the end if any leg failed. (Early
# HEAD/cd failures above already exit non-zero directly.)
FAIL=0
leg_fail() { if [ "$1" -ne 0 ]; then FAIL=1; echo "LEG_FAILED recorded (code $1)"; fi; }

# --- 1. npm ci ---
npm ci > "$WT/mac-npm-ci.log" 2>&1; ec=$?; echo "NPM_CI_EXIT=$ec"; leg_fail "$ec"
tail -3 "$WT/mac-npm-ci.log"

# --- 2. cargo check (src-tauri) ---
cargo check --locked --manifest-path src-tauri/Cargo.toml > "$WT/mac-cargo-check.log" 2>&1; ec=$?; echo "MAC_CARGO_CHECK_EXIT=$ec"; leg_fail "$ec"
tail -3 "$WT/mac-cargo-check.log"

# --- 3. cargo test (src-tauri) ---
cargo test --locked --manifest-path src-tauri/Cargo.toml > "$WT/mac-cargo.log" 2>&1; ec=$?; echo "MAC_CARGO_TEST_EXIT=$ec"; leg_fail "$ec"
grep -E "test result:" "$WT/mac-cargo.log" | tail -5
grep -E "^test .* FAILED|failures:" "$WT/mac-cargo.log" | head -10 || true
df -h / | tail -1

# --- 3b. cargo test (mcp-bridge) ---
cargo test --locked --manifest-path src-tauri/mcp-bridge/Cargo.toml > "$WT/mac-cargo-mcpbridge.log" 2>&1; ec=$?; echo "MAC_MCPBRIDGE_TEST_EXIT=$ec"; leg_fail "$ec"
grep -E "test result:" "$WT/mac-cargo-mcpbridge.log" | tail -3

# --- 4. vite build (frontend for the debug binary) ---
npx vite build > "$WT/mac-vite-build.log" 2>&1; ec=$?; echo "VITE_BUILD_EXIT=$ec"; leg_fail "$ec"
tail -3 "$WT/mac-vite-build.log"
df -h / | tail -1

# --- 5. debug build (for the GUI E2E wrapper) ---
cargo build --locked --manifest-path src-tauri/Cargo.toml > "$WT/mac-debug-build.log" 2>&1; ec=$?; echo "MAC_DEBUG_BUILD_EXIT=$ec"; leg_fail "$ec"
ls -la "$WT/src-tauri/target/debug/titer" 2>&1
df -h / | tail -1

# --- 6. Playwright (Vite server only) ---
# The Playwright suite IS the E2E suite (docs/gate.md): exactly one
# run per release gate, sharded across machines — never the whole
# suite here AND on XPS. TITER_UI_SHARD=1/2 runs this machine's half
# (pair with `npm run gate:release -- --shard 2/2` on XPS);
# TITER_SKIP_UI=1 when the other machine ran it whole. Unset = whole
# suite (single-machine gate). No coverage here: nightly/RC only.
if [ "${TITER_SKIP_UI:-}" = "1" ]; then
  echo "PLAYWRIGHT_SKIPPED=TITER_SKIP_UI (full E2E ran on the other gate machine)"
elif [ -n "${TITER_UI_SHARD:-}" ]; then
  npx playwright test --fully-parallel --shard="$TITER_UI_SHARD" > "$WT/mac-playwright.log" 2>&1; ec=$?; echo "PLAYWRIGHT_EXIT=$ec shard=$TITER_UI_SHARD"; leg_fail "$ec"
  tail -5 "$WT/mac-playwright.log"
else
  npx playwright test --fully-parallel > "$WT/mac-playwright.log" 2>&1; ec=$?; echo "PLAYWRIGHT_EXIT=$ec"; leg_fail "$ec"
  tail -5 "$WT/mac-playwright.log"
fi

# --- 7. GUI E2E MCP suite, RESIDUE ONLY (seq 935; wrapper .app + open; NEVER from SSH) ---
# Migrated cases (90 full + partial halves) assert the same pins in
# the leg-6 headless batch; this leg proves only what headless
# cannot: native launch/quit/window behavior and the Rust
# queue/close halves. Keep the --only list in sync with
# tests/plane27/e2e-headless.ts (RESIDUE + PARTIAL sets, minus
# state_t99 whose search remainder plane23-search covers headless).
if [ -x "$WT/src-tauri/target/debug/titer" ]; then
  PROFILE="$WT/e2e-home-mcp-gui"
  APPDATA="$PROFILE/Library/Application Support/net.smitpatel.titer"
  LAUNCH="$WT/tests/testdata/bom.hlx"
  # Build the wrapper .app (C launcher: GUI session, redirected HOME, exec debug binary with the launch file)
  mkdir -p "$WT/TiterE2E.app/Contents/MacOS"
  cat > "$WT/titer-e2e.c" <<'C_EOF'
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <fcntl.h>
int main(void) {
    setenv("HOME", "WT_HOME_PLACEHOLDER", 1);
    setenv("TITER_E2E_EXPECT_LAUNCH_FILE", "WT_LAUNCH_PLACEHOLDER", 1);
    int fd = open("WT_LOG_PLACEHOLDER", O_WRONLY|O_CREAT|O_TRUNC, 0644);
    if (fd >= 0) { dup2(fd, 1); dup2(fd, 2); if (fd > 2) close(fd); }
    char *args[] = {"titer", "WT_LAUNCH_PLACEHOLDER", NULL};
    execv("WT_BIN_PLACEHOLDER", args);
    perror("execv titer");
    return 1;
}
C_EOF
  sed -i '' \
    -e "s|WT_HOME_PLACEHOLDER|$PROFILE|" \
    -e "s|WT_LAUNCH_PLACEHOLDER|$LAUNCH|g" \
    -e "s|WT_LOG_PLACEHOLDER|$WT/e2e-app-gui.log|" \
    -e "s|WT_BIN_PLACEHOLDER|$WT/src-tauri/target/debug/titer|" \
    "$WT/titer-e2e.c"
  cc -O2 -o "$WT/TiterE2E.app/Contents/MacOS/titer-e2e" "$WT/titer-e2e.c" && echo "WRAPPER_BUILD_OK" || { echo "WRAPPER_BUILD_FAIL"; leg_fail 1; }
  cat > "$WT/TiterE2E.app/Contents/Info.plist" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>titer-e2e</string>
  <key>CFBundleIdentifier</key><string>net.smitpatel.titer</string>
  <key>CFBundleName</key><string>Titer</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
</dict>
</plist>
PLIST_EOF
  # Fresh disposable profile + MCP opt-in/allowlist (same shape as the 2.0.24 cut)
  rm -rf "$PROFILE"
  mkdir -p "$APPDATA/mcp"
  TS=$(date +%s)
  printf "{\"enabled\":true,\"ts\":%s}" "$TS" > "$APPDATA/mcp/mcp-opt-in.json"
  printf "{\"groups\":[\"read\",\"read_more\",\"feedback\",\"discovery\",\"project\",\"tabs\",\"tables\",\"analyses\",\"graphs\",\"export\",\"cloud\",\"destructive\",\"flow\"],\"ts\":%s}" "$TS" > "$APPDATA/mcp/mcp-allowlist.json"
  chmod 700 "$APPDATA/mcp" 2>/dev/null || true
  rm -rf "$WT/e2e-out-gui"; mkdir -p "$WT/e2e-out-gui"
  # Dev server first: the debug binary renders from it (see header). Fail
  # loudly when it never answers; without it the suite is a false RED.
  # Sweep 137: a server already answering on :1420 is NOT this gate's —
  # vite would silently move to :1421 while the debug binary (devUrl
  # :1420) renders the other worktree's frontend, and the suite would
  # verdict that code instead. Refuse the leg rather than test the
  # wrong frontend; likewise require our vite pid alive when :1420
  # answers, so a foreign server racing in cannot impersonate it.
  VITE_UP=0
  VITE_PID=""
  if [ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' http://localhost:1420/)" = "200" ]; then
    echo "VITE_PORT_1420_OCCUPIED — a foreign dev server already answers on :1420; refusing to verdict its frontend"
  else
    # NO_COLOR (CodeRabbit #393, 4975923051): FORCE_COLOR/CI can make
    # Vite bold the port in its log even to a file, splitting a
    # "localhost:1420" match on ANSI bytes. Keep the log plain.
    NO_COLOR=1 "$WT/node_modules/.bin/vite" > "$WT/mac-vite-dev.log" 2>&1 &
    VITE_PID=$!
    echo "vite dev server pid: $VITE_PID"
    for i in $(seq 1 30); do
      # Sweep 138: pid-alive + :1420 answering does not prove OUR
      # vite owns :1420 (a foreign server racing in after the
      # occupied check answers while ours sits on :1421). Require
      # our vite's own log to claim the :1420 Local URL.
      if [ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' http://localhost:1420/)" = "200" ] && kill -0 "$VITE_PID" 2>/dev/null && grep -q "localhost:1420" "$WT/mac-vite-dev.log" 2>/dev/null; then
        VITE_UP=1; echo "vite dev server up after ~$((i*2))s"; break
      fi
      sleep 2
    done
  fi
  if [ "$VITE_UP" != "1" ]; then
    echo "VITE_DEV_SERVER_DOWN — skipping GUI E2E (debug binary cannot render without it)"
    [ -n "$VITE_PID" ] && kill "$VITE_PID" 2>/dev/null || true
    echo "E2E_GUI_EXIT=NO_DEV_SERVER"; leg_fail 1
  else
  echo "launch file: $LAUNCH"
  open "$WT/TiterE2E.app"
  echo "wrapper opened via GUI session"
  for i in $(seq 1 90); do
    [ -f "$APPDATA/mcp/discovery.json" ] && { echo "discovery after ~$((i*2))s"; break; }
    sleep 2
  done
  if [ -f "$APPDATA/mcp/discovery.json" ]; then
    echo "waiting 20s for the cold-start file open to land before the suite"
    sleep 20
    DISCOVERY="$APPDATA/mcp/discovery.json"
    TITER_E2E_EXPECT_LAUNCH_FILE="$LAUNCH" /opt/homebrew/bin/python3 -B e2e/mcp/suite.py --repo . --profile "$PROFILE" --discovery "$DISCOVERY" --out-dir "$WT/e2e-out-gui" --only "state_q77_cli_arg,state_q42_clean_quit,state_m10_open_dedupe,state_m11_closed_window_jobs,state_q76_launch_isolation,state_q16_cancel_job,state_q35_cancel_paths,state_u02_first_launch,state_m09_fresh_reads" > "$WT/e2e-suite-gui.log" 2>&1; ec=$?; echo "E2E_GUI_EXIT=$ec"; leg_fail "$ec"
    tail -3 "$WT/e2e-suite-gui.log"
  else
    echo "NO DISCOVERY AFTER 180s"; leg_fail 1
    tail -20 "$WT/e2e-app-gui.log" 2>/dev/null || echo "(no app log)"
    echo "E2E_GUI_EXIT=NO_DISCOVERY"
  fi
  # Stop ONLY the gate's debug app, by its launch-file argv (never Smit's app).
  # (The binary path never appears in argv — argv[0] is "titer" — so match the
  # launch file instead; a tite[r] bracket pattern can never match -F.)
  APP_PID=$(ps -ax -o pid=,command= | grep -F "tests/testdata/bom.hlx" | grep -v grep | awk '{print $1}' | head -1)
  echo "gate app pid: ${APP_PID:-none}"
  [ -n "$APP_PID" ] && kill "$APP_PID" 2>/dev/null && echo "APP_STOPPED pid=$APP_PID" || echo "APP_NOT_RUNNING_AT_END"
  sleep 3
  ps aux | grep -F "/Applications/Titer.app" | grep -v grep | awk '{print "SMIT-TITER-AFTER-E2E pid="$2}' || true
  ps -ax -o pid=,command= | grep -F "tests/testdata/bom.hlx" | grep -v grep | head -3 || echo "NO_GATE_APP_RUNNING_AT_END"
  kill "$VITE_PID" 2>/dev/null && echo "VITE_DEV_SERVER_STOPPED pid=$VITE_PID" || true
  fi
else
  echo "E2E_GUI_EXIT=SKIPPED_NO_DEBUG_BINARY"; leg_fail 1
fi
df -h / | tail -1

# --- 8. aarch64 DMG build (release) ---
FREE_GB=$(df -g / | tail -1 | awk '{print $4}')
echo "free Gi before DMG build: $FREE_GB"
if [ "$FREE_GB" -ge 5 ]; then
  ./scripts/build-webr-repo.sh > "$WT/mac-webr-repo.log" 2>&1; ec=$?; echo "WEBR_REPO_EXIT=$ec"; leg_fail "$ec"
  tail -3 "$WT/mac-webr-repo.log"
  ./scripts/build-stdio-bridge.sh --target aarch64-apple-darwin > "$WT/mac-stdio-bridge.log" 2>&1; ec=$?; echo "STDIO_BRIDGE_EXIT=$ec"; leg_fail "$ec"
  tail -3 "$WT/mac-stdio-bridge.log"
  npx tauri build --target aarch64-apple-darwin > "$WT/mac-dmg.log" 2>&1; ec=$?; echo "DMG_BUILD_EXIT=$ec"; leg_fail "$ec"
  DMG="$WT/src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/Titer_${VERSION}_aarch64.dmg"
  ls -la "$DMG" 2>&1
  if [ -f "$DMG" ] && hdiutil verify "$DMG"; then
    shasum -a 256 "$DMG" | tee "$WT/mac-dmg.sha256"
  else
    echo "DMG_VERIFY_FAIL (missing or hdiutil verify failed: $DMG)"; leg_fail 1
  fi
  # --- DMG launch proof (isolated copy, GUI session, never /Applications) ---
  # NOTE: the proof app runs under Smit's real HOME (open(1) does not forward
  # env), so it overwrites his live profile's mcp/discovery.json. B-17:
  # back that file up before the launch and restore it right after the
  # proof app stops (below) — previously it was clobbered and never
  # restored. A disposable HOME needs a wrapper .app like the E2E step's;
  # not done here, so backup/restore is the guard.
  if [ -f "$DMG" ]; then
    PROOF_DIR="$HOME/titer-2025-gate-dmg-proof"
    rm -rf "$PROOF_DIR"; mkdir -p "$PROOF_DIR"
    hdiutil attach "$DMG" -nobrowse -readonly > "$WT/mac-dmg-mount.log" 2>&1; ec=$?; echo "DMG_MOUNT_EXIT=$ec"; leg_fail "$ec"
    MOUNT=$(awk -F'\t' '/\/Volumes\//{print $NF}' "$WT/mac-dmg-mount.log" | head -1)
    echo "mount: ${MOUNT:-unknown}"
    [ -n "$MOUNT" ] && ditto "$MOUNT/Titer.app" "$PROOF_DIR/Titer.app" && echo "PROOF_COPY_OK" || { echo "PROOF_COPY_FAIL"; leg_fail 1; }
    hdiutil detach "$MOUNT" 2>/dev/null || true
    /usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$PROOF_DIR/Titer.app/Contents/Info.plist" 2>&1
    SMIT_PID_BEFORE=$(ps -ax -o pid=,command= | grep -F "/Applications/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
    echo "smit app pid before proof launch: ${SMIT_PID_BEFORE:-not-running}"
    # B-17 backup: snapshot the live discovery.json (or record its
    # absence) before the proof launch overwrites it.
    LIVE_DISCOVERY="$HOME/Library/Application Support/net.smitpatel.titer/mcp/discovery.json"
    PROOF_BACKUP="$WT/mac-dmg-proof-discovery-backup.json"
    PROOF_BACKUP_PRESENT=0
    PROOF_BACKUP_FAILED=0
    PROOF_BACKUP_PRESERVE_FAILED=0
    # Low #6: a leftover backup means a previous run ended before its
    # restore (proof app still alive / killed mid-leg). Preserve it
    # under a timestamped name instead of clobbering the only copy of
    # the pre-proof profile; the fresh backup below then snapshots the
    # current live file as usual.
    # Sweep 133: a directory (or other non-regular file) at the
    # backup path is not a backup — refuse instead of mv/rm/cp
    # treating it as one and destroying whatever it holds.
    if [ -e "$PROOF_BACKUP" ] && [ ! -f "$PROOF_BACKUP" ]; then
      echo "DMG_PROOF_BACKUP_NOT_REGULAR $PROOF_BACKUP exists and is not a regular file; refusing"
      PROOF_BACKUP_PRESERVE_FAILED=1
      leg_fail 1
    fi
    if [ -f "$PROOF_BACKUP" ]; then
      # Sweep 133: unique suffix — two runs in the same second used
      # to overwrite the preserved archive.
      if mv "$PROOF_BACKUP" "$PROOF_BACKUP.prev-$(date +%Y%m%d%H%M%S)-$$-$RANDOM"; then
        echo "DMG_PROOF_BACKUP_PRESERVED previous unresolved backup moved aside"
      else
        # N7: the move did not preserve the backup, so the rm and the
        # fresh snapshot below would both destroy the only copy. Keep
        # it, skip the snapshot, and abort the leg at the check below.
        PROOF_BACKUP_PRESERVE_FAILED=1
        echo "DMG_PROOF_BACKUP_PRESERVE_FAIL previous unresolved backup kept in place"
        leg_fail 1
      fi
    fi
    if [ "$PROOF_BACKUP_PRESERVE_FAILED" != "1" ]; then
      rm -f "$PROOF_BACKUP"
    fi
    if [ "$PROOF_BACKUP_PRESERVE_FAILED" != "1" ] && [ -f "$LIVE_DISCOVERY" ]; then
      if cp "$LIVE_DISCOVERY" "$PROOF_BACKUP"; then
        PROOF_BACKUP_PRESENT=1
        echo "LIVE_PROFILE_BACKED_UP $LIVE_DISCOVERY"
      else
        PROOF_BACKUP_FAILED=1
        echo "LIVE_PROFILE_BACKUP_FAIL $LIVE_DISCOVERY"
      fi
    elif [ "$PROOF_BACKUP_PRESERVE_FAILED" = "1" ]; then
      # Sweep 133: snapshot skipped is not "absent" — log the truth.
      echo "LIVE_PROFILE_SNAPSHOT_SKIPPED preserve failed; live profile untouched"
    elif [ -e "$LIVE_DISCOVERY" ]; then
      echo "LIVE_PROFILE_NOT_REGULAR $LIVE_DISCOVERY exists and is not a regular file"
      PROOF_BACKUP_FAILED=1
    else
      echo "LIVE_PROFILE_ABSENT_BEFORE_PROOF $LIVE_DISCOVERY"
    fi
    # N9 retention: timestamped .prev-* preservation archives (created
    # when an unresolved backup is moved aside before this leg's fresh
    # snapshot) accumulate one per aborted run and hold copies of the
    # live profile. Keep the newest 3, prune the rest. Best-effort
    # hygiene: a failed prune logs DMG_PROOF_BACKUP_PRUNE_FAIL but does
    # not fail the leg — the newest archives, the ones a human would
    # restore from, are never the ones removed. ls -td is newest-first
    # (-d: never expand a directory operand into its contents)
    # and generated names are <backup>.prev-YYYYMMDDHHMMSS, so mtime
    # order matches name order. With no preservation step landed yet
    # there are no .prev-* files and this is a no-op.
    PROOF_BACKUP_PREV_KEEP=3
    # Sweep 133: glob array + mtime insertion sort, not ls|read —
    # a newline in the worktree path split one archive into two
    # bogus rm targets. Non-regular entries are never pruned.
    prev_backups=()
    for prev_backup in "$PROOF_BACKUP".prev-*; do
      [ -f "$prev_backup" ] || continue
      prev_backups+=("$prev_backup")
    done
    # Newest first (bash 3.2 on macOS: no mapfile/sort -z).
    sorted_prev=()
    for prev_backup in ${prev_backups[@]+"${prev_backups[@]}"}; do
      prev_mtime=$(stat -f %m "$prev_backup" 2>/dev/null || stat -c %Y "$prev_backup" 2>/dev/null || echo 0)
      inserted=0
      next_sorted=()
      for kept in ${sorted_prev[@]+"${sorted_prev[@]}"}; do
        kept_mtime=$(stat -f %m "$kept" 2>/dev/null || stat -c %Y "$kept" 2>/dev/null || echo 0)
        if [ "$inserted" = "0" ] && [ "$prev_mtime" -ge "$kept_mtime" ]; then
          next_sorted+=("$prev_backup")
          inserted=1
        fi
        next_sorted+=("$kept")
      done
      [ "$inserted" = "0" ] && next_sorted+=("$prev_backup")
      sorted_prev=("${next_sorted[@]}")
    done
    prev_index=0
    for prev_backup in ${sorted_prev[@]+"${sorted_prev[@]}"}; do
      prev_index=$((prev_index + 1))
      [ "$prev_index" -le "$PROOF_BACKUP_PREV_KEEP" ] && continue
      if rm -f "$prev_backup"; then
        echo "DMG_PROOF_BACKUP_PRUNED $prev_backup"
      else
        echo "DMG_PROOF_BACKUP_PRUNE_FAIL $prev_backup"
      fi
    done
    # F5: a failed backup is NOT "absent before" — the live file exists
    # but there is no copy to restore from. Abort this leg now, before
    # the proof app can clobber the live profile, and leave the live
    # file untouched.
    if [ "$PROOF_BACKUP_FAILED" = "1" ] || [ "$PROOF_BACKUP_PRESERVE_FAILED" = "1" ]; then
      echo "DMG_PROOF_ABORTED backup failed or unresolved backup unpreserved, live profile untouched"
      leg_fail 1
    else
      # Low#7: recorded so the absent-before restore below can tell a
      # proof-written discovery.json (mtime >= proof open) from one the
      # installed app created while the proof waited.
      PROOF_OPEN_EPOCH=$(date +%s)
      open "$PROOF_DIR/Titer.app"
      # Sweep 137: sample the installed app DURING the proof wait,
      # not just before/after — an installed app that starts and
      # quits inside this window publishes discovery.json itself,
      # and before/after sampling alone reads it as proof-owned
      # (the sweep-136 L2 guard's remaining hole). A pid different
      # from the before-pid (started, or restarted, during the
      # proof) marks the live file's ownership unverified below.
      SMIT_RESTARTED_DURING=""
      for i in $(seq 1 25); do
        sleep 1
        smit_during=$(ps -ax -o pid=,command= | grep -F "/Applications/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
        if [ -n "$smit_during" ] && [ "$smit_during" != "${SMIT_PID_BEFORE:-}" ]; then
          SMIT_RESTARTED_DURING="$smit_during"
        fi
      done
      PROOF_PID=$(ps -ax -o pid=,command= | grep -F "titer-2025-gate-dmg-proof/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
      echo "proof app pid: ${PROOF_PID:-NOT_RUNNING}"
      [ -n "$PROOF_PID" ] && echo "DMG_LAUNCH_PROOF=PASS pid=$PROOF_PID" || { echo "DMG_LAUNCH_PROOF=FAIL"; leg_fail 1; }
      SMIT_PID_AFTER=$(ps -ax -o pid=,command= | grep -F "/Applications/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
      echo "smit app pid after proof launch: ${SMIT_PID_AFTER:-not-running} (before: ${SMIT_PID_BEFORE:-not-running})"
      [ -n "$PROOF_PID" ] && kill "$PROOF_PID" 2>/dev/null && echo "PROOF_APP_STOPPED pid=$PROOF_PID" || true
      sleep 3
      # F5: a kill + fixed sleep is not proof the app exited — wait until
      # the proof PID is actually gone before touching the live profile,
      # or the app can rewrite discovery.json after the restore.
      PROOF_GONE=0
      if [ -n "$PROOF_PID" ]; then
        for i in $(seq 1 10); do
          kill -0 "$PROOF_PID" 2>/dev/null || { PROOF_GONE=1; break; }
          sleep 1
        done
        [ "$PROOF_GONE" = "1" ] && echo "PROOF_APP_EXITED pid=$PROOF_PID" || echo "PROOF_APP_STILL_RUNNING pid=$PROOF_PID after 10s"
      else
        PROOF_GONE=1
      fi
      ps -ax -o pid=,command= | grep -F "titer-2025-gate-dmg-proof/Titer.app/Contents/MacOS/Titer" | grep -v grep | head -2 || echo "NO_PROOF_APP_RUNNING_AT_END"
      # B-17 restore: put the live discovery.json back exactly as it was
      # before the proof launch (or remove the proof's file if there was
      # none), so the gate never leaves Smit's live profile clobbered.
      # F5: never restore while the proof app is still alive — abort the
      # leg instead and leave the live file as-is (the backup at
      # $PROOF_BACKUP still exists for a manual restore).
      if [ "$PROOF_GONE" != "1" ]; then
        echo "DMG_PROOF_ABORTED proof app still alive, live profile left as-is (backup: $PROOF_BACKUP)"
        leg_fail 1
      elif [ "$PROOF_BACKUP_PRESENT" = "1" ] && [ -n "${SMIT_RESTARTED_DURING:-}" ]; then
        # The installed app (re)started during the proof and may have
        # republished discovery.json with a fresh endpoint; restoring
        # the pre-proof backup over it would strand it on a stale
        # endpoint. Preserve the live file aside and abort the leg.
        PRESERVED_DISCOVERY="$WT/mac-dmg-proof-discovery-superseded-$(date +%Y%m%d%H%M%S)-$$.json"
        if [ -e "$LIVE_DISCOVERY" ] && mv "$LIVE_DISCOVERY" "$PRESERVED_DISCOVERY"; then
          echo "DMG_PROOF_ABORTED installed app restarted during proof (pid $SMIT_RESTARTED_DURING); live discovery preserved at $PRESERVED_DISCOVERY, backup at $PROOF_BACKUP; copy the right one back or toggle MCP to republish"
        else
          echo "DMG_PROOF_ABORTED installed app restarted during proof (pid $SMIT_RESTARTED_DURING); live profile left as-is (backup: $PROOF_BACKUP)"
        fi
        leg_fail 1
      elif [ "$PROOF_BACKUP_PRESENT" = "1" ]; then
        mkdir -p "$(dirname "$LIVE_DISCOVERY")" && cp "$PROOF_BACKUP" "$LIVE_DISCOVERY" && echo "LIVE_PROFILE_RESTORED $LIVE_DISCOVERY" || { echo "LIVE_PROFILE_RESTORE_FAIL backup=$PROOF_BACKUP"; leg_fail 1; }
      elif [ ! -e "$LIVE_DISCOVERY" ]; then
        echo "LIVE_PROFILE_ABSENT_RESTORED (still absent)"
      else
        # Low#7: absent-before must not blind-delete — the file now
        # present may be the installed app's discovery, created while
        # the proof waited (the installed server does not republish
        # after a delete, so connections fail until a toggle/restart).
        # Remove only proof-owned writes: installed app not running at
        # restore, not running before OR after the proof launch either
        # (sweep 136 L2: an installed app that ran during the proof
        # and quit before restore published this file itself, and the
        # server does not republish after a delete), AND mtime at/after
        # proof open. Otherwise move the file
        # aside (never leave unverified ownership in the live path: a
        # retry would back it up as the pre-existing original and could
        # PASS with a stale proof endpoint) and abort the leg.
        discovery_mtime=$(stat -f %m "$LIVE_DISCOVERY" 2>/dev/null || stat -c %Y "$LIVE_DISCOVERY" 2>/dev/null || echo 0)
        smit_now=$(ps -ax -o pid=,command= | grep -F "/Applications/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
        if [ -z "$smit_now" ] && [ -z "${SMIT_PID_BEFORE:-}" ] && [ -z "${SMIT_PID_AFTER:-}" ] && [ -z "${SMIT_RESTARTED_DURING:-}" ] && [ "$discovery_mtime" -ge "${PROOF_OPEN_EPOCH:-0}" ]; then
          rm -f "$LIVE_DISCOVERY" && echo "LIVE_PROFILE_ABSENT_RESTORED (removed proof discovery.json)"
        else
          PRESERVED_DISCOVERY="$WT/mac-dmg-proof-discovery-superseded-$(date +%Y%m%d%H%M%S)-$$.json"
          if mv "$LIVE_DISCOVERY" "$PRESERVED_DISCOVERY"; then
            echo "DMG_PROOF_ABORTED discovery ownership unverified (installed-app pid before/after/at restore: ${SMIT_PID_BEFORE:-none}/${SMIT_PID_AFTER:-none}/${smit_now:-none}, mtime=$discovery_mtime, proof_open=${PROOF_OPEN_EPOCH:-0}); unverified discovery preserved at $PRESERVED_DISCOVERY, live profile absent-restored; copy it back or toggle MCP to republish"
          else
            echo "DMG_PROOF_ABORTED discovery ownership unverified and could not preserve $LIVE_DISCOVERY (installed-app pid before/after/at restore: ${SMIT_PID_BEFORE:-none}/${SMIT_PID_AFTER:-none}/${smit_now:-none}, mtime=$discovery_mtime, proof_open=${PROOF_OPEN_EPOCH:-0}); live profile left as-is"
          fi
          leg_fail 1
        fi
      fi
    fi
  fi
else
  echo "DMG_BUILD_EXIT=SKIPPED_LOW_DISK free=${FREE_GB}Gi"; leg_fail 1
fi
df -h / | tail -1
ps aux | grep -F "/Applications/Titer.app" | grep -v grep | awk '{print "SMIT-TITER-FINAL pid="$2}' || true
echo "MAC-GATE-END $(date -u +%FT%TZ)"
# B-9: exit non-zero when any leg failed (the log above still prints in
# full). Without this the script always exited 0 and an automated
# staging-tip verdict read green on cargo/Playwright/DMG failures.
if [ "$FAIL" -ne 0 ]; then
  echo "MAC-GATE-VERDICT=FAIL"
  exit 1
fi
echo "MAC-GATE-VERDICT=PASS"
exit 0
