#!/bin/bash
# seq 185: run the device-route Mac GUI specs (quit dialogs, MCP toggle,
# gridlines) under node --test against a disposable profile + the given
# Titer binary. No wdio, no Playwright — the specs drive the real app
# through e2e/specs/helpers/mac-driver.js (JXA/AppleScript).
#
#   e2e/specs/run-mac-gui.sh <path-to-Titer-binary> [spec ...]
#
# Defaults: the three seq 185 specs, in order, serially (one Titer at a
# time — the driver targets the process by name). The binary is the
# executable inside the .app bundle, e.g.
#   ~/e2e-2022-batch/src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Titer.app/Contents/MacOS/Titer
#
# Safety: refuses to run while any Titer process is already up (it would
# be Smit's session or another lane's); the app runs under a disposable
# HOME profile that is removed on success and kept on failure for
# diagnosis; cleanup kills ONLY the PIDs the specs recorded, never by name.
set -u

BIN="${1:?usage: run-mac-gui.sh <path-to-Titer-binary> [spec ...]}"
[ "$(uname)" = "Darwin" ] || { echo "run-mac-gui.sh runs on macOS only"; exit 2; }
export PATH="/opt/homebrew/bin:$PATH"
command -v node >/dev/null || { echo "node not found (expected /opt/homebrew/bin/node)"; exit 2; }
[ -x "$BIN" ] || { echo "no executable binary at $BIN"; exit 2; }
if pgrep -x Titer >/dev/null; then
  echo "REFUSE: a Titer process is already running — not touching another session; re-run when it is down"
  pgrep -x Titer
  exit 3
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RUN_DIR="$ROOT/.mac-gui-run"
PROFILE="$RUN_DIR/profile"
SAMPLE_SRC="$ROOT/samples/Titer Sample.hlx"
[ -f "$SAMPLE_SRC" ] || { echo "sample project missing at $SAMPLE_SRC"; exit 2; }

rm -rf "$RUN_DIR"
mkdir -p "$PROFILE"
cp "$SAMPLE_SRC" "$RUN_DIR/seq185-sample.hlx"

export SEQ185_PROFILE="$PROFILE"
export SEQ185_BIN="$BIN"
export SEQ185_FILE="$RUN_DIR/seq185-sample.hlx"

if [ "$#" -ge 2 ]; then
  shift
  SPECS=("$@")
else
  SPECS=(
    e2e/specs/mac-quit-dialogs.e2e.js
    e2e/specs/mac-mcp-toggle.e2e.js
    e2e/specs/mac-gridlines.e2e.js
  )
fi

rc=0
for spec in "${SPECS[@]}"; do
  echo "=== seq185: $spec ==="
  node --test --test-concurrency=1 "$ROOT/$spec" || rc=$?
done

# Cleanup: kill only the app PIDs the specs recorded.
if [ -f "$PROFILE/app.pid" ]; then
  pid="$(cat "$PROFILE/app.pid")"
  if kill -0 "$pid" 2>/dev/null; then
    echo "cleaning up leftover Titer pid $pid"
    kill "$pid" 2>/dev/null || true
    sleep 2
    kill -9 "$pid" 2>/dev/null || true
  fi
fi

if [ "$rc" -eq 0 ]; then
  rm -rf "$RUN_DIR"
  echo "seq185: all specs passed; disposable profile removed"
else
  echo "seq185: FAILURES (rc=$rc); disposable profile kept at $RUN_DIR for diagnosis"
fi
exit "$rc"
