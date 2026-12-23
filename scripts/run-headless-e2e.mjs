// One-command headless E2E: npm run test:e2e:headless [-- --coverage] [-- <playwright args>]
// Default: the batch below — headless-*.spec.ts plus the plane23/24
// mocked-bridge specs (sweep 136; mocked Tauri bridge, no Mac), the
// seq 923 multi-window spec, and the seq 931/932/935 migrated MCP-suite
// cases (numeric 68, core, state, Plotly, FlowJo job chain); the Mac
// gate GUI leg is residue-only (suite.py --only, mac-gate.sh).
// --all: the whole Playwright UI suite. --coverage: collect Chromium
// JS coverage and print the TS coverage report; the ratchet check
// runs only with --all (sweep 133: the baseline is a whole-suite
// figure, so checking the headless batch against it always failed
// and taught people to ignore the ratchet).
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const args = process.argv.slice(2);
const coverage = args.includes("--coverage");
const all = args.includes("--all");
const passthrough = args.filter((a) => a !== "--coverage" && a !== "--all");

if (coverage) rmSync("coverage/raw", { recursive: true, force: true });
const env = { ...process.env, ...(coverage ? { TITER_COVERAGE: "1" } : {}) };
const batch = ["tests/ui/headless-app.spec.ts", "tests/ui/headless-dialogs.spec.ts", "tests/ui/seq750-print.spec.ts", "tests/ui/headless-telemetry.spec.ts", "tests/ui/headless-project.spec.ts", "tests/ui/headless-updater.spec.ts", "tests/ui/headless-flow.spec.ts", "tests/ui/headless-fcs-open.spec.ts", "tests/ui/headless-flow-comp.spec.ts", "tests/ui/headless-flow-comp2.spec.ts", "tests/ui/headless-flow-comp3.spec.ts", "tests/ui/headless-flow-comp4.spec.ts", "tests/ui/plane23-search.spec.ts", "tests/ui/plane24-frame-provenance.spec.ts", "tests/ui/multi-window.spec.ts", "tests/ui/headless-numeric-a.spec.ts", "tests/ui/headless-numeric-b.spec.ts", "tests/ui/headless-core.spec.ts", "tests/ui/headless-state.spec.ts", "tests/ui/headless-plotly.spec.ts", "tests/ui/headless-flow-chain.spec.ts", "tests/ui/headless-flow-axis-gate.spec.ts", "tests/ui/headless-flowjo-chain31.spec.ts", "tests/ui/headless-fcs-lane-a.spec.ts", "tests/ui/headless-flow-gate-edit.spec.ts", "tests/ui/headless-batch-21512.spec.ts", "tests/ui/headless-prism963.spec.ts"];const specs = all ? passthrough : [...batch, ...passthrough];
const run = spawnSync("npx", ["playwright", "test", ...specs], { stdio: "inherit", env, shell: process.platform === "win32" });
if (!coverage) process.exit(run.status ?? 1);
if (coverage) {
  // Sweep 134: --all with passthrough filters (--grep, one spec) is
  // not the whole suite either; ratchet only the unfiltered run.
  const wholeSuite = all && passthrough.length === 0;
  const reportArgs = wholeSuite ? ["scripts/coverage-report.mjs", "--check"] : ["scripts/coverage-report.mjs"];
  if (!wholeSuite) console.log("coverage: batch report only — ratchet check needs the whole suite (--all --coverage)");
  const report = spawnSync(process.execPath, reportArgs, { stdio: "inherit" });
  // Raw Chromium coverage is ~19 GB for the whole suite and filled
  // the Mac gate disk twice (Dec 22); the report is the artifact,
  // the raw dump never survives the run.
  rmSync("coverage/raw", { recursive: true, force: true });
  process.exit(run.status !== 0 ? (run.status ?? 1) : (report.status ?? 1));
}
