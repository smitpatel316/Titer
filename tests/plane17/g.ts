/// <reference types="node" />
/* global console, process */
// Lane G (Plane 934): behavioural pin for the Rust coverage ratchet.
//
// Drives scripts/rust-coverage.mjs with stub llvm-cov JSON fixtures:
// parser sums only src-tauri/src files, totals fallback works, the
// floor verdict passes at/above and fails below, malformed inputs fail
// closed (throw / exit 2), and the CLI subprocess exits 0/1/2 on the
// pass / below-floor / malformed rows. Also pins the baseline file:
// floorPercent is the measured line percent rounded DOWN to one
// decimal (or, while unmeasured, measuredPercent is null AND the
// floor is 0 — an unmeasured baseline must never pose as a number).
//
// FAIL on base main (no scripts/rust-coverage.mjs → import throws),
// PASS on the lane head. Run: node --import tsx tests/plane17/g.ts
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error -- plain .mjs script, no type declarations
import { evaluate, loadFloor, parseLinesTotals } from "../../scripts/rust-coverage.mjs";

const REPO_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const SCRIPT = join(REPO_ROOT, "scripts/rust-coverage.mjs");

let failed = 0;
function ok(cond: boolean, label: string) {
  console.log(`${cond ? "ok" : "FAIL"} - ${label}`);
  if (!cond) failed += 1;
}
function throws(fn: () => unknown, label: string) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  ok(threw, label);
}
const approx = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// Full llvm-cov export shape with summary-only per-file summaries.
const exportFixture = {
  data: [
    {
      totals: { lines: { count: 9999, covered: 1, percent: 0.01 } },
      files: [
        { filename: "/repo/src-tauri/src/main.rs", summary: { lines: { count: 200, covered: 50 } } },
        { filename: "/repo/src-tauri/src/mcp.rs", summary: { lines: { count: 100, covered: 50 } } },
        // outside the include prefix: must not enter the sum
        { filename: "/repo/src-tauri/build.rs", summary: { lines: { count: 9000, covered: 9000 } } },
        { filename: "/home/u/.cargo/registry/src/dep/lib.rs", summary: { lines: { count: 5000, covered: 0 } } },
      ],
    },
  ],
};

ok(existsSync(SCRIPT), "ratchet script exists at scripts/rust-coverage.mjs");
const summed = parseLinesTotals(exportFixture);
ok(summed.count === 300 && summed.covered === 100 && approx(summed.percent, 100 / 3) && summed.files === 2,
  `parser sums src-tauri/src files only (got ${summed.covered}/${summed.count} = ${summed.percent})`);

// Totals fallback: no matching files → the totals entry wins.
const totalsOnly = parseLinesTotals({ data: [{ totals: { lines: { count: 40, covered: 10 } } }] });
ok(totalsOnly.count === 40 && approx(totalsOnly.percent, 25), "totals fallback when no per-file rows match");
// Bare summary shapes.
ok(approx(parseLinesTotals({ lines: { count: 4, covered: 1 } }).percent, 25), "bare {lines} summary parses");
ok(approx(parseLinesTotals({ totals: { lines: { count: 4, covered: 3 } } }).percent, 75), "bare {totals} summary parses");

// Floor verdicts.
ok(evaluate(33.34, 33.3).pass, "at/above floor passes");
ok(evaluate(33.3, 33.3).pass, "exactly at floor passes");
ok(!evaluate(33.29, 33.3).pass, "below floor fails");

// Fail closed on malformed input — never a guessed percentage.
throws(() => parseLinesTotals(null), "null input throws");
throws(() => parseLinesTotals({}), "empty object throws");
throws(() => parseLinesTotals({ lines: { count: 0, covered: 0 } }), "zero count throws");
throws(() => parseLinesTotals({ lines: { count: 10, covered: 11 } }), "covered > count throws");
throws(() => parseLinesTotals({ lines: { count: "10", covered: 5 } }), "non-numeric count throws");

// Baseline coherency: floor is the measured value rounded down to 1dp,
// or 0 while unmeasured (measuredPercent null).
const baseline = JSON.parse(readFileSync(join(REPO_ROOT, "scripts/rust-coverage-baseline.json"), "utf8"));
const { floorPercent } = loadFloor();
ok(floorPercent === baseline.floorPercent, "script default floor reads the baseline file");
if (baseline.measuredPercent == null) {
  ok(baseline.measured === false && floorPercent === 0, "unmeasured baseline: measured=false and floor 0 (no invented number)");
} else {
  const roundedDown = Math.floor(baseline.measuredPercent * 10) / 10;
  ok(baseline.measured === true && approx(floorPercent, roundedDown),
    `floor ${floorPercent} is measured ${baseline.measuredPercent} rounded down (${roundedDown})`);
  ok(typeof baseline.tool === "string" && typeof baseline.toolVersion === "string", "baseline names the tool + version");
}

// CLI subprocess rows over stub fixture files.
const dir = mkdtempSync(join(tmpdir(), "rust-cov-g-"));
try {
  const write = (name: string, body: unknown) => {
    const path = join(dir, name);
    writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body));
    return path;
  };
  const runCli = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: REPO_ROOT });
  const pass = runCli("--input", write("pass.json", exportFixture), "--fail-under", "33.3");
  ok(pass.status === 0, `CLI passes above floor (exit ${pass.status})`);
  const below = runCli("--input", write("below.json", exportFixture), "--fail-under", "33.4");
  ok(below.status === 1, `CLI fails below floor (exit ${below.status})`);
  const bad = runCli("--input", write("bad.json", { lines: { count: 0, covered: 0 } }));
  ok(bad.status === 2, `CLI fails closed on malformed summary (exit ${bad.status})`);
  const missing = runCli("--input", join(dir, "nope.json"));
  ok(missing.status === 2, `CLI fails closed on missing summary (exit ${missing.status})`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\nplane17/g: FAIL (${failed})` : "\nplane17/g: PASS");
process.exitCode = failed ? 1 : 0;
