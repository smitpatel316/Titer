// One-command headless E2E: npm run test:e2e:headless [-- --coverage] [-- <playwright args>]
// Default: the batch below — headless-*.spec.ts plus the plane23/24
// mocked-bridge specs (sweep 136; mocked Tauri bridge, no Mac), the
// seq 923 multi-window spec, and the seq 931/932/935 migrated MCP-suite
// cases (numeric 68, core, state, Plotly, FlowJo job chain); the Mac
// gate GUI leg is residue-only (suite.py --only, mac-gate.sh).
// --all: the whole Playwright UI suite. This IS the E2E suite —
// there is no separate "UI components" run beside it (docs/gate.md).
// --coverage: collect Chromium JS coverage and print the TS coverage
// report; the ratchet check runs only on the whole suite (sweep 133:
// the baseline is a whole-suite figure, so checking a subset against
// it always failed and taught people to ignore the ratchet). Coverage
// is nightly/RC only, not per-gate: instrumentation + raw writes are
// the expensive part (19 GB raw crashed the Mac disk; raw is now
// deduplicated + capped, tests/ui/coverage-raw.ts). Sharded coverage
// (--shard i/n): each shard collects raw only; merge the shards'
// coverage/raw dirs and run coverage-report --check once on the merge.
// Raw is deleted ONLY after a whole-suite successful suite+report
// (sweep 163 C1: shard/subset raw must survive for the merge; a
// failed suite keeps it too). --keep-raw retains even then.
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Playwright flags that do not narrow which tests run. Anything else
// (spec path, --grep, --shard, --project, unknown flag) is not the
// whole suite and must not ratchet. The old `passthrough.length===0`
// check meant the gate's own --workers/--fully-parallel silently
// disabled the ratchet on every warm-gate run.
const NON_NARROWING = new Map([
  ["--workers", true], ["--fully-parallel", false], ["--reporter", true],
  ["--retries", true], ["--timeout", true], ["--max-failures", true],
  ["--quiet", false],
]);

/** Is this passthrough the unfiltered whole suite? (pinned) */
export function isWholeSuite(passthrough) {
  for (let i = 0; i < passthrough.length; i++) {
    const [flag, inline] = passthrough[i].split("=", 2);
    if (!NON_NARROWING.has(flag)) return false;
    if (NON_NARROWING.get(flag) && inline === undefined) i++;
  }
  return true;
}

/** Force coverage env both ways (C6): a leaked TITER_COVERAGE=1 must
 * not turn a plain run into unreported coverage collection. */
export function coverageEnv(env, coverage) {
  return { ...env, TITER_COVERAGE: coverage ? "1" : "0" };
}
/** Per-invocation coverage raw dir (CodeRabbit #510): parallel
 * coverage lanes on distinct ports must not delete or mix each
 * other's raw. Explicit TITER_COVERAGE_RAW_DIR wins; a non-default
 * TITER_E2E_PORT gets coverage/raw-<port>; default unchanged. */
export function coverageRawDir(env = {}) {
  if (env.TITER_COVERAGE_RAW_DIR) return env.TITER_COVERAGE_RAW_DIR;
  const port = env.TITER_E2E_PORT;
  if (port != null && port !== "") {
    // Sweep 167 C1: the port was interpolated unchecked, so
    // TITER_E2E_PORT=../../x turned the raw dir into a traversal
    // path that main() then rmSync'd recursively before Playwright
    // ever validated the port. Same range as playwright.config.ts.
    if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
      throw new Error(`TITER_E2E_PORT must be a port number, got ${port}`);
    }
    // Sweep 171: normalize (04178 is the default port, not a
    // distinct raw-04178 lane Playwright would never use).
    const normalized = String(Number(port));
    if (normalized !== "4178") return `coverage/raw-${normalized}`;
  }
  return "coverage/raw";
}
/** The only dirs this runner may recursively delete (sweep 167 C1):
 *  <cwd>/coverage/raw or raw-<port>, no symlink components. An
 *  explicit TITER_COVERAGE_RAW_DIR outside that shape (traversal,
 *  absolute elsewhere, the repo/home itself) is refused loudly
 *  instead of rmSync'd. Merged shard raw for the report can live
 *  anywhere — coverage-report only reads it; deletion is the hazard. */
export function safeCoverageRawDir(cwd, rawDir) {
  const resolved = resolve(cwd, rawDir);
  const coverageDir = resolve(cwd, "coverage");
  if (dirname(resolved) !== coverageDir || !/^raw(-\d+)?$/.test(basename(resolved))) {
    throw new Error(
      `coverage: refusing to delete raw dir ${rawDir} — it must be coverage/raw or ` +
      `coverage/raw-<port> under ${cwd} (TITER_COVERAGE_RAW_DIR traversal guard)`);
  }
  for (const p of [coverageDir, resolved]) {
    if (existsSync(p) && lstatSync(p).isSymbolicLink()) {
      throw new Error(`coverage: refusing to delete raw dir through symlink ${p}`);
    }
  }
  return resolved;
}
/** Delete raw only on whole-suite success (C1), never shard/subset/fail. */
export function shouldDeleteRaw({ coverage, wholeSuite, keepRaw, suiteCode, reportCode }) {
  return Boolean(coverage && wholeSuite && !keepRaw && suiteCode === 0 && reportCode === 0);
}

function main() {
const args = process.argv.slice(2);
const coverage = args.includes("--coverage");
const all = args.includes("--all");
const keepRaw = args.includes("--keep-raw");
const passthrough = args.filter((a) => a !== "--coverage" && a !== "--all" && a !== "--keep-raw");

const rawDir = coverageRawDir(process.env);
// Validate before ANY recursive delete (and before Playwright starts,
// so a bad raw dir fails fast instead of after a full suite).
const safeRawDir = coverage ? safeCoverageRawDir(process.cwd(), rawDir) : null;
if (coverage) rmSync(safeRawDir, { recursive: true, force: true });
const env = { ...coverageEnv(process.env, coverage), TITER_COVERAGE_RAW_DIR: rawDir };
const batch = ["tests/ui/headless-app.spec.ts", "tests/ui/headless-dialogs.spec.ts", "tests/ui/seq750-print.spec.ts", "tests/ui/headless-telemetry.spec.ts", "tests/ui/headless-project.spec.ts", "tests/ui/headless-updater.spec.ts", "tests/ui/headless-flow.spec.ts", "tests/ui/headless-fcs-open.spec.ts", "tests/ui/headless-flow-comp.spec.ts", "tests/ui/headless-flow-comp2.spec.ts", "tests/ui/headless-flow-comp3.spec.ts", "tests/ui/headless-flow-comp4.spec.ts", "tests/ui/plane23-search.spec.ts", "tests/ui/plane24-frame-provenance.spec.ts", "tests/ui/multi-window.spec.ts", "tests/ui/headless-numeric-a.spec.ts", "tests/ui/headless-numeric-b.spec.ts", "tests/ui/headless-core.spec.ts", "tests/ui/headless-state.spec.ts", "tests/ui/headless-plotly.spec.ts", "tests/ui/headless-flow-chain.spec.ts", "tests/ui/headless-flow-axis-gate.spec.ts", "tests/ui/headless-flowjo-chain31.spec.ts", "tests/ui/headless-fcs-lane-a.spec.ts", "tests/ui/headless-flow-gate-edit.spec.ts", "tests/ui/headless-batch-21512.spec.ts", "tests/ui/headless-prism963.spec.ts", "tests/ui/headless-entry-paths.spec.ts", "tests/ui/headless-entry-paths2.spec.ts", "tests/ui/headless-runner.spec.ts"];const specs = all ? passthrough : [...batch, ...passthrough];
const run = spawnSync("npx", ["playwright", "test", ...specs], { stdio: "inherit", env, shell: process.platform === "win32" });
if (!coverage) process.exit(run.status ?? 1);
if (coverage) {
  const wholeSuite = all && isWholeSuite(passthrough);
  const reportArgs = wholeSuite
    ? ["scripts/coverage-report.mjs", "--check", "--raw-dir", rawDir]
    : ["scripts/coverage-report.mjs", "--raw-dir", rawDir];
  if (!wholeSuite) console.log("coverage: subset/shard report only — ratchet needs the whole suite (--all --coverage unsharded, or merge shard raw and run coverage-report --check)");
  const report = spawnSync(process.execPath, reportArgs, { stdio: "inherit" });
  const code = report.status ?? 1;
  if (shouldDeleteRaw({ coverage, wholeSuite, keepRaw, suiteCode: run.status ?? 1, reportCode: code }) &&
      existsSync(safeRawDir)) {
    // Re-validate: the suite itself could have replaced raw with a symlink.
    rmSync(safeCoverageRawDir(process.cwd(), rawDir), { recursive: true, force: true });
    console.log("coverage: raw deleted after successful report (--keep-raw to retain)");
  } else if (existsSync(rawDir)) {
    console.log(`coverage: raw KEPT at ${rawDir} — shard/subset/failure raw is the merge input. ` +
      "Copy every shard's raw dir into one merged dir, then run: " +
      "node scripts/coverage-report.mjs --check --raw-dir <merged>");
  }
  // A failing suite must fail the run even when the report passes.
  process.exit(run.status !== 0 ? (run.status ?? 1) : code);
}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
