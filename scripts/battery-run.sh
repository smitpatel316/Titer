#!/usr/bin/env bash
# Seq 188 battery gate slice: 1 real file with a plan, 1 synthetic, 1
# expected-reject — the repeatability proof that the adopted driver runs
# the import -> analyse -> export -> re-import loop against a live app.
#
# Usage: scripts/battery-run.sh <discovery.json> [--corpus-root DIR] [--out-dir DIR]
#   discovery.json is the running app's <app_data>/mcp/discovery.json
#   (endpoint + token). The app must be running with MCP on.
#   --corpus-root defaults to the repo root (the manifest paths are
#   test-corpus/... relative to it, testdata ../tests/testdata/...).
#   --out-dir defaults to .battery-gate-slice/ (gitignored).
# Exit 0 only if every slice file passed AND the per-file JSONL evidence
# exists with verdict events.
#
# Full 233-file release battery (same driver, same manifest and plan):
#   python3 scripts/battery-driver.py <discovery> \
#     --files tests/battery/files-manifest-233.json \
#     --plan tests/battery/coverage-plan.json \
#     --corpus-root <corpus> --out-dir <out> --start 0 --count 233
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DISCOVERY="${1:?usage: battery-run.sh <discovery.json> [--corpus-root DIR] [--out-dir DIR]}"
shift
CORPUS_ROOT="$ROOT"
OUT_DIR="$ROOT/.battery-gate-slice"
while [ $# -gt 0 ]; do case "$1" in
  --corpus-root) CORPUS_ROOT="$2"; shift 2;;
  --out-dir) OUT_DIR="$2"; shift 2;;
  *) echo "unknown arg: $1" >&2; exit 2;;
esac; done
[ -f "$DISCOVERY" ] || { echo "discovery file not found: $DISCOVERY" >&2; exit 2; }
SLICE_MANIFEST="$(mktemp)"
trap 'rm -f "$SLICE_MANIFEST"' EXIT
python3 - "$ROOT/tests/battery/files-manifest-233.json" "$ROOT/tests/battery/coverage-plan.json" "$SLICE_MANIFEST" <<'PY'
import json, sys
manifest = json.load(open(sys.argv[1]))
plan = json.load(open(sys.argv[2]))
planned = {f for info in plan["items"].values() for b in ("real", "synthetic") for f in info.get(b, [])}
def base(p): return p.split("/")[-1]
real = next(f for f in manifest["files"] if f["class"] == "real" and base(f["path"]) in planned)
synthetic = next((f for f in manifest["files"] if f["class"] == "synthetic" and base(f["path"]) in planned),
                 next(f for f in manifest["files"] if f["class"] == "synthetic"))
reject = next(f for f in manifest["files"] if f["class"] == "reject")
json.dump({"files": [real, synthetic, reject]}, open(sys.argv[3], "w"), indent=1)
print("slice:", [base(f["path"]) for f in (real, synthetic, reject)])
PY
rm -rf "$OUT_DIR"
python3 "$ROOT/scripts/battery-driver.py" "$DISCOVERY" \
  --files "$SLICE_MANIFEST" --plan "$ROOT/tests/battery/coverage-plan.json" \
  --corpus-root "$CORPUS_ROOT" --out-dir "$OUT_DIR" --start 0 --count 3
python3 - "$OUT_DIR" <<'PY'
import json, os, sys
out = sys.argv[1]
names = sorted(os.listdir(os.path.join(out, "per-file")))
assert len(names) == 3, f"expected 3 per-file JSONLs, got {names}"
for name in names:
    recs = [json.loads(l) for l in open(os.path.join(out, "per-file", name))]
    assert any(r.get("event") == "verdict" for r in recs), f"{name}: no verdict event"
print("gate slice evidence OK:", names)
PY
echo "battery gate slice: PASS"
