/// <reference types="node" />
// Seq 931/932/935 inventory pin (Round 27 Lane E): the 102-case MCP
// suite (11 core + 68 numeric + 21 state + 2 Plotly) dispositioned
// per case — migrated headless, partial (headless half + named Mac
// residue), native residue, or pre-existing coverage — with the
// spec/batch/mac-gate wiring cross-checked against the files on
// disk. Fails on the base commit (no plane27 specs, no --only
// residue leg); passes once migrated. The integrator's one-line
// checks.ts dirScripts wiring (plane27 -> test:plane27) is what
// lets seq551 see this directory; until it lands at drain, the
// checks.ts run shows that single seq551 failure by design.
import { readFileSync } from "node:fs";

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

// ------------------------------------------------------------- inventory

const numericSrc = read("e2e/mcp/cases_numeric.py");
// Sweep 138: bound the parse at the list's closing bracket — slicing
// to EOF let any later ("num_…") tuple mask a deleted case.
const numericStart = numericSrc.indexOf("NUMERIC_CASES = [");
const numericBlock = numericSrc.slice(numericStart, numericSrc.indexOf("\n]", numericStart));
const numericNames = [...numericBlock.matchAll(/\("((?:num)_[^"]+)"/g)].map((m) => m[1]);
assert(numericNames.length === 68, `NUMERIC_CASES should list 68 cases, parsed ${numericNames.length}`);
assert(new Set(numericNames).size === 68, "numeric case names must be unique");

const stateSrc = read("e2e/mcp/cases_state.py");
const stateStart = stateSrc.indexOf("_STATE_CASES = [");
const stateBlock = stateSrc.slice(stateStart, stateSrc.indexOf("\n]", stateStart));
const stateNames = [...stateBlock.matchAll(/\("((?:state)_[^"]+)"/g)].map((m) => m[1]);
assert(stateNames.length === 21, `_STATE_CASES should list 21 cases, parsed ${stateNames.length}`);

const CORE = [
  "tools_list",
  "state_q77_cli_arg",
  "import_prism_demo",
  "roundtrip_hlx_demo",
  "import_pzfx_survival",
  "logrank_pin",
  "roundtrip_prism_survival",
  "roundtrip_pzfx_survival",
  "negative_control_truncated",
  "negative_control_mutated_pzfx",
  "invalid_file_rejects",
];
const PLOTLY = ["plotly_svg_ids_deterministic", "plotly_figure_svg_deterministic"];

const ALL = [...CORE, ...numericNames, ...stateNames, ...PLOTLY];
assert(ALL.length === 102, `inventory should total 102 cases, parsed ${ALL.length}`);
assert(new Set(ALL).size === 102, "inventory names must be unique across groups");

// ------------------------------------------------------------ disposition

// Fully migrated this lane (same pins, mocked bridge).
const FULL_CORE = [
  "import_prism_demo",
  "roundtrip_hlx_demo",
  "import_pzfx_survival",
  "logrank_pin",
  "roundtrip_prism_survival",
  "roundtrip_pzfx_survival",
  "negative_control_mutated_pzfx",
  "invalid_file_rejects",
];
const FULL_STATE = [
  "state_q15_shapiro_wizard",
  "state_q67_table_types",
  "state_d02_import_notice",
  "state_d03_import_saveable",
  "state_q34_hlx_schema",
  "state_q78_no_spurious_updated",
  "state_t96_batch_magic",
  "state_t100_duplicate_family",
  "state_t103_clone_graph",
  "state_t104_summary_subcolumns",
  "state_t107_error_format",
  "state_t112_frozen_orphaned",
];
// Headless half migrated; the named remainder stays on the Mac leg.
const PARTIAL = [
  "state_q16_cancel_job", // frontend cancel/discard pin; Rust queue statuses residue
  "state_q35_cancel_paths", // leg (d) named save/save-back; close legs (a)-(c) residue
  "state_m09_fresh_reads", // legs 1-4 + explicit-path export; default-path leg 5 residue
  "state_u02_first_launch", // in-session seeded project; discovery-off launch residue
  "state_t99_search_highlight", // file-level highlight; search UI in plane23-search
];
// Wholly native: launch args, clean quit, window dedupe/destroy, launch isolation.
const RESIDUE = [
  "state_q77_cli_arg",
  "state_q42_clean_quit",
  "state_m10_open_dedupe",
  "state_m11_closed_window_jobs",
  "state_q76_launch_isolation",
];
// Covered before this lane, verified unchanged.
const PREEXISTING = ["tools_list", "negative_control_truncated"];

const FULL = [...FULL_CORE, ...numericNames, ...FULL_STATE, ...PLOTLY];
assert(FULL.length === 90, `FULL should be 90 cases (68 numeric + 8 core + 12 state + 2 plotly), got ${FULL.length}`);
const groups: Array<[string, string[]]> = [
  ["FULL", FULL],
  ["PARTIAL", PARTIAL],
  ["RESIDUE", RESIDUE],
  ["PREEXISTING", PREEXISTING],
];
const seen = new Set<string>();
for (const [label, names] of groups) {
  for (const name of names) {
    assert(ALL.includes(name), `${label} names unknown case ${name}`);
    assert(!seen.has(name), `case ${name} dispositioned twice (in ${label})`);
    seen.add(name);
  }
}
assert(seen.size === ALL.length, `disposition must cover all 102 cases (covered ${seen.size})`);

// ------------------------------------------------------------ spec evidence

const numericSpec = read("tests/ui/headless-numeric-a.spec.ts") + read("tests/ui/headless-numeric-b.spec.ts");
for (const name of numericNames) {
  assert(numericSpec.includes(`"${name}: migrated numeric pin (seq931)"`), `numeric spec missing test for ${name}`);
}

const coreSpec = read("tests/ui/headless-core.spec.ts");
for (const name of FULL_CORE) {
  // Title evidence, not a bare substring a comment could satisfy.
  assert(coreSpec.includes(`test("${name}:`), `core spec missing test for ${name}`);
}

const stateSpec = read("tests/ui/headless-state.spec.ts");
for (const name of [...FULL_STATE, ...PARTIAL]) {
  assert(
    stateSpec.includes(`test("${name}:`) || stateSpec.includes(`test("${name} `),
    `state spec missing test for ${name}`,
  );
}

const plotlySpec = read("tests/ui/headless-plotly.spec.ts");
for (const name of PLOTLY) {
  assert(plotlySpec.includes(`test("${name}:`), `plotly spec missing test for ${name}`);
}

// negative_control_truncated: batch-1 headless-project pin (unchanged).
assert(
  read("tests/ui/headless-project.spec.ts").includes("negative_control_truncated"),
  "headless-project must keep the negative_control_truncated pin",
);
// tools_list: cargo-pinned count (112) in the MCP Rust tests (A class).
assert(
  read("src-tauri/src/mcp/tests/allowlist_and_settings.rs").includes("assert_eq!(all.len(), 120"),
  "cargo tool-count pin (112) must still cover tools_list",
);
// t99 search-UI remainder: plane23-search ProjectSearch coverage.
assert(read("tests/ui/plane23-search.spec.ts").includes("ProjectSearch"), "plane23-search must cover the search UI remainder");

// --------------------------------------------------------------- wiring

const batchSrc = read("scripts/run-headless-e2e.mjs");
// Parse the batch array (comments stripped): a spec named only in a
// comment is not wired (the plane24/e lesson, applied here too).
const batchBody = (/const batch = \[([^\]]*)\]/.exec(batchSrc)?.[1] ?? "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/.*$/gm, "");
const batch = [...batchBody.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
for (const spec of [
  "seq750-print.spec.ts",
  "headless-numeric-a.spec.ts",
  "headless-numeric-b.spec.ts",
  "headless-core.spec.ts",
  "headless-state.spec.ts",
  "headless-plotly.spec.ts",
  "headless-flow-chain.spec.ts",
]) {
  assert(batch.includes(`tests/ui/${spec}`), `run-headless-e2e batch missing ${spec}`);
}
assert(read("tests/ui/headless-flow-chain.spec.ts").includes("apply-flow-compensation"), "flow-chain spec must drive the compensation job");

const macGate = read("scripts/mac-gate.sh");
const onlyMatch = macGate.match(/--only "([^"]+)"/);
assert(onlyMatch !== null, "mac-gate leg 7 must pass suite.py --only (seq935 residue leg)");
const macOnly = new Set((onlyMatch?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean));
// Mac leg = residue + partial remainders, minus t99 whose search-UI
// remainder plane23-search already proves headless (leg 6).
const expectedMacOnly = new Set([...RESIDUE, ...PARTIAL.filter((n) => n !== "state_t99_search_highlight")]);
assert(
  macOnly.size === expectedMacOnly.size && [...expectedMacOnly].every((n) => macOnly.has(n)),
  `mac-gate --only must be exactly RESIDUE+PARTIAL (${[...expectedMacOnly].sort().join(",")}), got ${[...macOnly].sort().join(",")}`,
);
// Native-only legs survive the shrink.
for (const marker of ["hdiutil verify", "DMG_LAUNCH_PROOF", "leg_fail"]) {
  assert(macGate.includes(marker), `mac-gate lost native leg marker ${marker}`);
}
assert(read("e2e/mcp/suite.py").includes("--only"), "suite.py must implement --only filtering");

const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
const plane27 = pkg.scripts?.["test:plane27"] ?? "";
assert(plane27.includes("tests/plane27/headless-harness.ts"), "test:plane27 must run headless-harness.ts");
assert(plane27.includes("tests/plane27/e2e-headless.ts"), "test:plane27 must run e2e-headless.ts");
assert((pkg.scripts?.test ?? "").includes("npm run test:plane27"), "npm test must chain test:plane27 (seq551)");

const scoped = read("scripts/scoped-gate.mjs");
assert(scoped.includes('["plane27", [npm, "run", "test:plane27"]]'), "scoped-gate must carry the plane27 leg");

console.log(
  `e2e-headless inventory OK: 102 cases = ${FULL.length} full (68 numeric + ${FULL_CORE.length} core + ${FULL_STATE.length} state + ${PLOTLY.length} plotly) ` +
    `+ ${PARTIAL.length} partial-halves + ${RESIDUE.length} native residue + ${PREEXISTING.length} preexisting; ` +
    `mac-gate leg 7 residue-only (${macOnly.size} cases).`,
);
