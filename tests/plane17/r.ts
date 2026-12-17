/// <reference types="node" />
/* global console, process */
// Lane R (Round 17): pin for CodeRabbit review 6382603901 findings
// R17-N1..N4 on scripts/rust-coverage.mjs (PR #286, Lane G).
//
// N1 (line 75): include-prefix must match a directory boundary, not any
//   substring — a checkout under `src-tauri/src-worktree/…` must not pull
//   `src-tauri/build.rs` into the coverage sum.
// N2 (lines 99-103): every value-taking option requires an operand;
//   blank `--fail-under` is rejected (never Number("")===0 PASS), while
//   explicit "0" stays valid.
// N3 (line 124): `--output` resolves once against the caller's cwd and
//   the same absolute path goes to cargo (cwd=REPO_ROOT) and checkFile.
// N4 (line 124): the output file's parent directory is created before
//   the cargo export (cargo-llvm-cov does not create it).
//
// FAIL on base f9ab52ef (#286 head as reviewed), PASS on this head.
// N3/N4 drive `--measure` with a stub `cargo` on PATH that mimics
// cargo-llvm-cov: `--version` probe exits 0; the export writes the
// summary JSON to --output-path relative to its own cwd and fails when
// the parent directory does not exist. Run: node --import tsx tests/plane17/r.ts
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error -- plain .mjs script, no type declarations
import { parseLinesTotals } from "../../scripts/rust-coverage.mjs";

const REPO_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const SCRIPT = join(REPO_ROOT, "scripts/rust-coverage.mjs");

let failed = 0;
function ok(cond: boolean, label: string) {
  console.log(`${cond ? "ok" : "FAIL"} - ${label}`);
  if (!cond) failed += 1;
}
const approx = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// ── N1: directory-boundary include match ─────────────────────────────
const worktreeFixture = {
  data: [
    {
      totals: { lines: { count: 9999, covered: 1 } },
      files: [
        { filename: "/repo/src-tauri/src/main.rs", summary: { lines: { count: 200, covered: 50 } } },
        { filename: "/tmp/src-tauri/src-worktree/Titer/src-tauri/build.rs", summary: { lines: { count: 9000, covered: 9000 } } },
        { filename: "/repo/src-tauri/src2/evil.rs", summary: { lines: { count: 700, covered: 700 } } },
      ],
    },
  ],
};
const summed = parseLinesTotals(worktreeFixture);
ok(summed.count === 200 && summed.covered === 50 && summed.files === 1 && approx(summed.percent, 25),
  `N1: only src-tauri/src/* files enter the sum (got ${summed.covered}/${summed.count}, ${summed.files} files)`);

// ── N2 + CLI rows ────────────────────────────────────────────────────
const dir = mkdtempSync(join(tmpdir(), "rust-cov-r-"));
try {
  const write = (name: string, body: unknown) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(body));
    return path;
  };
  const runCli = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: REPO_ROOT });
  const tenPct = write("ten.json", { lines: { count: 10, covered: 1 } });
  const blank = runCli("--input", tenPct, "--fail-under", "");
  ok(blank.status === 2, `N2: blank --fail-under rejected, no false PASS (exit ${blank.status})`);
  const spaces = runCli("--input", tenPct, "--fail-under", " ");
  ok(spaces.status === 2, `N2: whitespace --fail-under rejected (exit ${spaces.status})`);
  const dangling = runCli("--input", tenPct, "--output");
  ok(dangling.status === 2, `N2: dangling --output operand rejected (exit ${dangling.status})`);
  const zero = runCli("--input", tenPct, "--fail-under", "0");
  ok(zero.status === 0, `N2 control: explicit --fail-under 0 is valid (exit ${zero.status})`);
  const notNum = runCli("--input", tenPct, "--fail-under", "abc");
  ok(notNum.status === 2, `N2 control: non-numeric --fail-under fails closed (exit ${notNum.status})`);

  // ── N3/N4: --measure with a stub cargo ─────────────────────────────
  const stubBin = join(dir, "stubbin");
  mkdirSync(stubBin);
  const stub = join(stubBin, "cargo");
  writeFileSync(stub, [
    "#!/bin/sh",
    'if [ "$1" = "llvm-cov" ] && [ "$2" = "--version" ]; then echo "cargo-llvm-cov 0.9.4-stub"; exit 0; fi',
    'out=""; prev=""',
    'for a in "$@"; do if [ "$prev" = "--output-path" ]; then out="$a"; fi; prev="$a"; done',
    "printf '%s' '{\"lines\":{\"count\":4,\"covered\":4}}' > \"$out\" || exit 1",
    "exit 0",
    "",
  ].join("\n"));
  chmodSync(stub, 0o755);
  const callerDir = join(dir, "caller");
  mkdirSync(callerDir);
  const env = { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ""}` };
  const runMeasure = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: callerDir, env });

  const rel = runMeasure("--measure", "--output", "rel.json", "--fail-under", "50");
  ok(rel.status === 0 && existsSync(join(callerDir, "rel.json")),
    `N3: relative --output resolves against caller cwd for cargo + check (exit ${rel.status})`);

  const nestedAbs = join(callerDir, "deep", "nested", "sum.json");
  const nested = runMeasure("--measure", "--output", nestedAbs, "--fail-under", "50");
  ok(nested.status === 0 && existsSync(nestedAbs),
    `N4: missing output parent directory is created before export (exit ${nested.status})`);
} finally {
  // Base-code runs write the relative output under REPO_ROOT (the bug);
  // never leave it behind in either worktree.
  rmSync(join(REPO_ROOT, "rel.json"), { force: true });
  rmSync(join(REPO_ROOT, "sub"), { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\nplane17/r: FAIL (${failed})` : "\nplane17/r: PASS");
process.exitCode = failed ? 1 : 0;
