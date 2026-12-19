/// <reference types="node" />
// Seq 926 + 929 pins: coverage-diff classification and the coverage
// ratchet floor. The baseline served floor must never sit below the
// 2.13.0 measured 52.11% again (it sat at a stale 28.05% from Dec 16
// while served coverage climbed past 52% — a ratchet that cannot
// fail is not a ratchet).
//
//   node --import tsx tests/coverage-diff/coverage-diff.ts
import { deepStrictEqual, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error plain .mjs script, no types
import { findUnpinned } from "../../scripts/coverage-diff.mjs";

const checks: [string, () => void][] = [];
const check = (name: string, fn: () => void) => checks.push([name, fn]);

check("seq926: changed src file referenced by a test is pinned, unreferenced is reported", () => {
  const tests = ['import { x } from "../../src/lib/backup";', "readFileSync('src-tauri/src/backup.rs')"];
  deepStrictEqual(
    findUnpinned(["src/lib/backup.ts", "src/lib/never-pinned.ts", "docs/readme.md"], tests),
    ["src/lib/never-pinned.ts"],
  );
});

check("sweep144: changed Rust file with no test reference is reported", () => {
  const tests = ["readFileSync('src-tauri/src/backup.rs')"];
  deepStrictEqual(
    findUnpinned(["src-tauri/src/backup.rs", "src-tauri/src/never-pinned.rs"], tests),
    ["src-tauri/src/never-pinned.rs"],
  );
});

check("seq926: basename-stem import counts, empty diff reports nothing", () => {
  deepStrictEqual(findUnpinned(["src/views/graphs/legend.ts"], ['from "./legend"']), []);
  deepStrictEqual(findUnpinned([], []), []);
});

check("seq929: served coverage floor is at least the 2.13.0 measured 52.11%", () => {
  const baseline = JSON.parse(
    readFileSync(new URL("../../tests/coverage-baseline.json", import.meta.url), "utf8"),
  );
  ok(baseline.ts.servedLinePct >= 52.11, `served floor ${baseline.ts.servedLinePct} < 52.11`);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.error(`FAIL - ${name}: ${(e as Error).message}`); }
}
if (failed) process.exit(1);
console.log(`coverage-diff: ${checks.length} checks passed`);
