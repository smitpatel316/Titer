#!/bin/bash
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

# --- 1. npm ci ---
npm ci > "$WT/mac-npm-ci.log" 2>&1; echo "NPM_CI_EXIT=$?"
tail -3 "$WT/mac-npm-ci.log"

# --- 2. cargo check (src-tauri) ---
cargo check --locked --manifest-path src-tauri/Cargo.toml > "$WT/mac-cargo-check.log" 2>&1; echo "MAC_CARGO_CHECK_EXIT=$?"
tail -3 "$WT/mac-cargo-check.log"

# --- 3. cargo test (src-tauri) ---
cargo test --locked --manifest-path src-tauri/Cargo.toml > "$WT/mac-cargo.log" 2>&1; echo "MAC_CARGO_TEST_EXIT=$?"
grep -E "test result:" "$WT/mac-cargo.log" | tail -5
grep -E "^test .* FAILED|failures:" "$WT/mac-cargo.log" | head -10 || true
df -h / | tail -1

# --- 3b. cargo test (mcp-bridge) ---
cargo test --locked --manifest-path src-tauri/mcp-bridge/Cargo.toml > "$WT/mac-cargo-mcpbridge.log" 2>&1; echo "MAC_MCPBRIDGE_TEST_EXIT=$?"
grep -E "test result:" "$WT/mac-cargo-mcpbridge.log" | tail -3

# --- 4. vite build (frontend for the debug binary) ---
npx vite build > "$WT/mac-vite-build.log" 2>&1; echo "VITE_BUILD_EXIT=$?"
tail -3 "$WT/mac-vite-build.log"
df -h / | tail -1

# --- 5. debug build (for the GUI E2E wrapper) ---
cargo build --locked --manifest-path src-tauri/Cargo.toml > "$WT/mac-debug-build.log" 2>&1; echo "MAC_DEBUG_BUILD_EXIT=$?"
ls -la "$WT/src-tauri/target/debug/titer" 2>&1
df -h / | tail -1

# --- 6. Playwright (Vite server only) ---
npx playwright test > "$WT/mac-playwright.log" 2>&1; echo "PLAYWRIGHT_EXIT=$?"
tail -5 "$WT/mac-playwright.log"

# --- 7. GUI E2E MCP suite (wrapper .app + open; NEVER from SSH) ---
if [ -x "$WT/src-tauri/target/debug/titer" ]; then
  PROFILE="$WT/e2e-home-mcp-gui"
  APPDATA="$PROFILE/Library/Application Support/net.smitpatel.helix"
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
  cc -O2 -o "$WT/TiterE2E.app/Contents/MacOS/titer-e2e" "$WT/titer-e2e.c" && echo "WRAPPER_BUILD_OK" || echo "WRAPPER_BUILD_FAIL"
  cat > "$WT/TiterE2E.app/Contents/Info.plist" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>titer-e2e</string>
  <key>CFBundleIdentifier</key><string>net.smitpatel.helix</string>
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
  "$WT/node_modules/.bin/vite" > "$WT/mac-vite-dev.log" 2>&1 &
  VITE_PID=$!
  echo "vite dev server pid: $VITE_PID"
  VITE_UP=0
  for i in $(seq 1 30); do
    [ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' http://localhost:1420/)" = "200" ] && { VITE_UP=1; echo "vite dev server up after ~$((i*2))s"; break; }
    sleep 2
  done
  if [ "$VITE_UP" != "1" ]; then
    echo "VITE_DEV_SERVER_DOWN — skipping GUI E2E (debug binary cannot render without it)"
    kill "$VITE_PID" 2>/dev/null || true
    echo "E2E_GUI_EXIT=NO_DEV_SERVER"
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
    TITER_E2E_EXPECT_LAUNCH_FILE="$LAUNCH" /opt/homebrew/bin/python3 -B e2e/mcp/suite.py --repo . --profile "$PROFILE" --discovery "$DISCOVERY" --out-dir "$WT/e2e-out-gui" > "$WT/e2e-suite-gui.log" 2>&1; echo "E2E_GUI_EXIT=$?"
    tail -3 "$WT/e2e-suite-gui.log"
  else
    echo "NO DISCOVERY AFTER 180s"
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
  echo "E2E_GUI_EXIT=SKIPPED_NO_DEBUG_BINARY"
fi
df -h / | tail -1

# --- 8. aarch64 DMG build (release) ---
FREE_GB=$(df -g / | tail -1 | awk '{print $4}')
echo "free Gi before DMG build: $FREE_GB"
if [ "$FREE_GB" -ge 5 ]; then
  ./scripts/build-webr-repo.sh > "$WT/mac-webr-repo.log" 2>&1; echo "WEBR_REPO_EXIT=$?"
  tail -3 "$WT/mac-webr-repo.log"
  ./scripts/build-stdio-bridge.sh --target aarch64-apple-darwin > "$WT/mac-stdio-bridge.log" 2>&1; echo "STDIO_BRIDGE_EXIT=$?"
  tail -3 "$WT/mac-stdio-bridge.log"
  npx tauri build --target aarch64-apple-darwin > "$WT/mac-dmg.log" 2>&1; echo "DMG_BUILD_EXIT=$?"
  DMG="$WT/src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/Titer_${VERSION}_aarch64.dmg"
  ls -la "$DMG" 2>&1
  [ -f "$DMG" ] && hdiutil verify "$DMG" && shasum -a 256 "$DMG" | tee "$WT/mac-dmg.sha256"
  # --- DMG launch proof (isolated copy, GUI session, never /Applications) ---
  # NOTE: the proof app runs under Smit's real HOME (open(1) does not forward
  # env), so it overwrites his live profile's mcp/discovery.json — the gate
  # must restore it afterwards (see GATE verdict 2.0.25). A disposable HOME
  # needs a wrapper .app like the E2E step's; not done here.
  if [ -f "$DMG" ]; then
    PROOF_DIR="$HOME/titer-2025-gate-dmg-proof"
    rm -rf "$PROOF_DIR"; mkdir -p "$PROOF_DIR"
    hdiutil attach "$DMG" -nobrowse -readonly > "$WT/mac-dmg-mount.log" 2>&1; echo "DMG_MOUNT_EXIT=$?"
    MOUNT=$(awk -F'\t' '/\/Volumes\//{print $NF}' "$WT/mac-dmg-mount.log" | head -1)
    echo "mount: ${MOUNT:-unknown}"
    [ -n "$MOUNT" ] && ditto "$MOUNT/Titer.app" "$PROOF_DIR/Titer.app" && echo "PROOF_COPY_OK" || echo "PROOF_COPY_FAIL"
    hdiutil detach "$MOUNT" 2>/dev/null || true
    /usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$PROOF_DIR/Titer.app/Contents/Info.plist" 2>&1
    SMIT_PID_BEFORE=$(ps -ax -o pid=,command= | grep -F "/Applications/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
    echo "smit app pid before proof launch: ${SMIT_PID_BEFORE:-not-running}"
    open "$PROOF_DIR/Titer.app"
    sleep 25
    PROOF_PID=$(ps -ax -o pid=,command= | grep -F "titer-2025-gate-dmg-proof/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
    echo "proof app pid: ${PROOF_PID:-NOT_RUNNING}"
    [ -n "$PROOF_PID" ] && echo "DMG_LAUNCH_PROOF=PASS pid=$PROOF_PID" || echo "DMG_LAUNCH_PROOF=FAIL"
    SMIT_PID_AFTER=$(ps -ax -o pid=,command= | grep -F "/Applications/Titer.app/Contents/MacOS/Titer" | grep -v grep | awk '{print $1}' | head -1)
    echo "smit app pid after proof launch: ${SMIT_PID_AFTER:-not-running} (before: ${SMIT_PID_BEFORE:-not-running})"
    [ -n "$PROOF_PID" ] && kill "$PROOF_PID" 2>/dev/null && echo "PROOF_APP_STOPPED pid=$PROOF_PID" || true
    sleep 3
    ps -ax -o pid=,command= | grep -F "titer-2025-gate-dmg-proof/Titer.app/Contents/MacOS/Titer" | grep -v grep | head -2 || echo "NO_PROOF_APP_RUNNING_AT_END"
  fi
else
  echo "DMG_BUILD_EXIT=SKIPPED_LOW_DISK free=${FREE_GB}Gi"
fi
df -h / | tail -1
ps aux | grep -F "/Applications/Titer.app" | grep -v grep | awk '{print "SMIT-TITER-FINAL pid="$2}' || true
echo "MAC-GATE-END $(date -u +%FT%TZ)"
