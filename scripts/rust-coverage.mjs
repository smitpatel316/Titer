/* global console, process */
// Rust line-coverage ratchet (Plane 934, owed lane (b) round 17).
//
// Mirrors the TS coverage ratchet concept (served 28.05% / overall 18.93%
// on the round-17 brief; no TS ratchet config exists on main 31fd7ca8 —
// grep of package.json + scripts/ finds none, so this is the first
// ratchet script in the tree): measure `src-tauri` line coverage with
// cargo-llvm-cov, compare against a floor pinned in
// scripts/rust-coverage-baseline.json, and fail under the floor.
//
// Usage:
//   node scripts/rust-coverage.mjs --measure [--fail-under <pct>]
//       [--output <summary.json>] [--manifest-path <Cargo.toml>]
//     Runs `cargo llvm-cov --locked --json --summary-only`, then checks
//     the resulting summary against the floor. Requires cargo-llvm-cov
//     (`cargo install cargo-llvm-cov --locked`) and the llvm-tools
//     rustup component (`rustup component add llvm-tools`); if either is
//     missing the script exits 2 and prints the install commands — it
//     never invents a percentage.
//   node scripts/rust-coverage.mjs --input <summary.json> [--fail-under <pct>]
//     Checks an existing llvm-cov JSON export (summary-only or full)
//     without re-running the build. Exit 0 at/above the floor, 1 below
//     it, 2 when the input is missing or malformed (fail closed).
//
// Metric: lines covered / lines counted, summed over files under
// src-tauri/src (the crate's own sources; build scripts, gen/, and
// dependency sources are excluded by the include prefix).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const BASELINE_PATH = resolve(REPO_ROOT, "scripts/rust-coverage-baseline.json");
export const INCLUDE_PREFIX = "src-tauri/src";

export function loadFloor(path = BASELINE_PATH) {
  const baseline = JSON.parse(readFileSync(path, "utf8"));
  const floor = baseline?.floorPercent;
  if (typeof floor !== "number" || !Number.isFinite(floor) || floor < 0 || floor > 100) {
    throw new Error(`baseline floorPercent must be a number in [0, 100], got ${JSON.stringify(floor)}`);
  }
  return { floorPercent: floor, baseline };
}

function lineStats(node, label) {
  const count = node?.count;
  const covered = node?.covered;
  if (typeof count !== "number" || typeof covered !== "number" || !Number.isFinite(count) || !Number.isFinite(covered)) {
    throw new Error(`${label}: lines.count/covered must be finite numbers`);
  }
  if (count <= 0) throw new Error(`${label}: lines.count must be > 0, got ${count}`);
  if (covered < 0 || covered > count) throw new Error(`${label}: covered (${covered}) outside [0, count (${count})]`);
  return { count, covered };
}

/**
 * Extract {covered, count, percent} for the line metric from an
 * llvm-cov JSON export. Accepts the full export shape
 * ({data: [{totals, files[]}]}) and a bare summary ({lines} or
 * {totals: {lines}}). When per-file entries under the include prefix
 * exist they are summed; otherwise the totals entry is used. Throws
 * on any malformed shape — callers must fail closed, never guess.
 */
export function parseLinesTotals(json, includePrefix = INCLUDE_PREFIX) {
  if (!json || typeof json !== "object") throw new Error("coverage input must be a JSON object");
  const first = Array.isArray(json.data) ? json.data[0] : json;
  if (!first || typeof first !== "object") throw new Error("coverage input has no data section");
  const files = Array.isArray(first.files) ? first.files : [];
  let covered = 0;
  let count = 0;
  let matched = 0;
  for (const file of files) {
    const name = String(file?.filename ?? "").replaceAll("\\", "/");
    if (!name.includes(includePrefix)) continue;
    const stats = lineStats(file?.summary?.lines ?? file?.lines, `file ${name}`);
    covered += stats.covered;
    count += stats.count;
    matched += 1;
  }
  if (matched > 0) return { covered, count, percent: (covered / count) * 100, files: matched };
  const stats = lineStats(first.totals?.lines ?? first.lines, "totals");
  return { covered: stats.covered, count: stats.count, percent: (stats.covered / stats.count) * 100, files: 0 };
}

export function evaluate(percent, floorPercent) {
  if (typeof percent !== "number" || !Number.isFinite(percent)) throw new Error(`percent must be finite, got ${percent}`);
  if (typeof floorPercent !== "number" || !Number.isFinite(floorPercent) || floorPercent < 0 || floorPercent > 100) {
    throw new Error(`floorPercent must be in [0, 100], got ${floorPercent}`);
  }
  return { pass: percent >= floorPercent, margin: percent - floorPercent };
}

function parseArgs(argv) {
  const args = { measure: false, input: null, output: null, failUnder: null, manifestPath: null, includePrefix: INCLUDE_PREFIX };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--measure") args.measure = true;
    else if (arg === "--input") args.input = argv[++i];
    else if (arg === "--output") args.output = argv[++i];
    else if (arg === "--manifest-path") args.manifestPath = argv[++i];
    else if (arg === "--include") args.includePrefix = argv[++i];
    else if (arg === "--fail-under") args.failUnder = Number(argv[++i]);
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

const USAGE = `Usage:
  node scripts/rust-coverage.mjs --measure [--fail-under <pct>] [--output <summary.json>]
  node scripts/rust-coverage.mjs --input <summary.json> [--fail-under <pct>]
Exit codes: 0 = at/above floor, 1 = below floor, 2 = tooling/input error (fail closed).`;

function runMeasure(args) {
  const probe = spawnSync("cargo", ["llvm-cov", "--version"], { encoding: "utf8" });
  if (probe.status !== 0) {
    console.error("cargo-llvm-cov is not available. Install it with:");
    console.error("  cargo install cargo-llvm-cov --locked");
    console.error("  rustup component add llvm-tools");
    return 2;
  }
  const manifestPath = args.manifestPath ?? resolve(REPO_ROOT, "src-tauri/Cargo.toml");
  const output = args.output ?? resolve(REPO_ROOT, "target/rust-coverage-summary.json");
  const result = spawnSync(
    "cargo",
    ["llvm-cov", "--locked", "--manifest-path", manifestPath, "--json", "--summary-only", "--output-path", output],
    { stdio: "inherit", cwd: REPO_ROOT },
  );
  if (result.status !== 0) {
    console.error(`cargo llvm-cov exited with code ${result.status}`);
    return 2;
  }
  return checkFile(output, args);
}

function checkFile(path, args) {
  if (!existsSync(path)) {
    console.error(`coverage summary not found: ${path}`);
    return 2;
  }
  let floorPercent;
  try {
    floorPercent = args.failUnder ?? loadFloor().floorPercent;
    const totals = parseLinesTotals(JSON.parse(readFileSync(path, "utf8")), args.includePrefix);
    const verdict = evaluate(totals.percent, floorPercent);
    console.log(
      `rust coverage: ${totals.percent.toFixed(2)}% lines (${totals.covered}/${totals.count}` +
        `${totals.files ? `, ${totals.files} files under ${args.includePrefix}` : ", totals entry"})` +
        ` — floor ${floorPercent}% — ${verdict.pass ? "PASS" : "FAIL"} (margin ${verdict.margin >= 0 ? "+" : ""}${verdict.margin.toFixed(2)})`,
    );
    return verdict.pass ? 0 : 1;
  } catch (error) {
    console.error(`rust coverage check failed closed: ${error.message}`);
    return 2;
  }
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.message}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(USAGE);
    return;
  }
  if (args.measure && args.input) {
    console.error("--measure and --input are mutually exclusive");
    process.exitCode = 2;
    return;
  }
  if (args.measure) {
    process.exitCode = runMeasure(args);
    return;
  }
  if (!args.input) {
    console.error(`an --input <summary.json> or --measure run is required\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  process.exitCode = checkFile(resolve(args.input), args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
