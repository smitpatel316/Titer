/// <reference types="node" />
// Plane 8 lane C pins (claims audit), standalone:
// `node --import tsx tests/plane8/claims-audit.ts`.
// FAIL on base c122cf5d: README still said 61 analyses, a 94.5% Prism
// coverage figure and an "all 56 analyses" catalogue absolute; the AI
// starter prompt said 54 graph types; the Rust titer_run_analysis /
// titer_get_analysis_params arg descriptions said 61 analysis types;
// settings.rs counted 74 checkboxes; the README prism-script line
// claimed ExportCSV/ExportTXT commands that do not exist; ROADMAP
// Track 15 kept a present-tense "still a single file" after the Track
// 20 split, and Tracks 4/7/20 module sizes had drifted from wc -l.
// PASS on head. Every count below is derived from its registry at run
// time (union literals, picker lists, hint annotations, fixture lists,
// wc -l semantics), never restated as a literal — the R6E approach
// (PR #176, still open) re-derived on current main.
import { ok, strictEqual } from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const quoted = (s: string) => [...s.matchAll(/"([a-z0-9\-]+)"/g)].map((m) => m[1]);
const fmt = (n: number) => n.toLocaleString("en-US");
const lineCount = (rel: string) => (read(rel).match(/\n/g) ?? []).length;

let passed = 0;
let failed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } catch (err) {
    failed++;
    console.log(`not ok ${passed + failed} - ${name}`);
    console.log(`  ${err instanceof Error ? err.message : String(err)}`);
  }
};

// ── Registry derivations ──────────────────────────────────────────────
const typesSrc = read("src/store/types.ts");
const graphUnion = quoted(typesSrc.slice(typesSrc.indexOf("export type GraphType"), typesSrc.indexOf(";", typesSrc.indexOf("export type GraphType"))));
const flowGraphs = graphUnion.filter((t) => t.startsWith("flow-"));
const graphsSrc = read("src/views/graphs/index.ts");
const pickerBlock = graphsSrc.slice(
  graphsSrc.indexOf("export const GRAPH_OPTIONS_BY_TABLE"),
  graphsSrc.indexOf("const SUMMARY_GRAPHS"),
);
const pickerGraphs = [...new Set(quoted(pickerBlock).filter((t) => graphUnion.includes(t)))];

const statsTypesSrc = read("src/stats/types.ts");
const analysisUnion = quoted(
  statsTypesSrc.slice(
    statsTypesSrc.indexOf("export type AnalysisType"),
    statsTypesSrc.indexOf(";", statsTypesSrc.indexOf("export type AnalysisType")),
  ),
);

const palettesSrc = read("src/lib/palettes.ts");
const paletteBlock = palettesSrc.slice(palettesSrc.indexOf("export const PALETTES"), palettesSrc.indexOf("\n];"));
const paletteCount = (paletteBlock.match(/name:\s*"/g) ?? []).length;

const MCP_FILES = [
  "src-tauri/src/mcp.rs",
  "src-tauri/src/mcp/settings.rs",
  "src-tauri/src/mcp/clients.rs",
  "src-tauri/src/mcp/args.rs",
  "src-tauri/src/mcp/tools_read.rs",
  "src-tauri/src/mcp/tools_tables.rs",
  "src-tauri/src/mcp/tools_analyses.rs",
  "src-tauri/src/mcp/tools_graphs.rs",
  "src-tauri/src/mcp/tools_settings.rs",
  "src-tauri/src/mcp/tools_repro.rs",
  "src-tauri/src/mcp/readers.rs",
];
const mcpSrc = MCP_FILES.map(read).join("\n");
const readOnly = (mcpSrc.match(/read_only_hint = true/g) ?? []).length;
const mutating = (mcpSrc.match(/read_only_hint = false/g) ?? []).length;

const whatsNew = read("src/lib/whats-new.ts");
const parityMax = Math.max(...[...whatsNew.matchAll(/(\d+) of 470/g)].map((m) => Number(m[1])));
const parityPct = ((parityMax / 470) * 100).toFixed(1);

const fixturesBlock = read("tests/pzfx-write.ts");
const fixtureCount = [
  ...fixturesBlock
    .slice(fixturesBlock.indexOf("const FIXTURES"), fixturesBlock.indexOf("] as const;", fixturesBlock.indexOf("const FIXTURES")))
    .matchAll(/"([^"]+)"/g),
].length;

const rVersion = read("src/stats/webr.ts").match(/export const R_VERSION = "([^"]+)"/)?.[1];
const tableUnion = quoted(typesSrc.slice(typesSrc.indexOf("export type TableType"), typesSrc.indexOf(";", typesSrc.indexOf("export type TableType"))));
const pkg = JSON.parse(read("package.json")) as { version: string };

const countRegistrations = (rel: string) => (read(rel).match(/^\s*check\(/gm) ?? []).length;
const registeredChecks =
  countRegistrations("tests/checks.ts") +
  readdirSync(join(ROOT, "tests/checks"))
    .filter((n) => n.endsWith(".ts"))
    .reduce((sum, n) => sum + countRegistrations(`tests/checks/${n}`), 0);

const readme = read("README.md");
const roadmap = read("ROADMAP.md");

// ── README ────────────────────────────────────────────────────────────
check("README graph-type count matches the GraphType union and pickers", () => {
  strictEqual(flowGraphs.length, 5);
  ok(
    readme.includes(`**${graphUnion.length} graph types** (${pickerGraphs.length} in the standard pickers, plus ${flowGraphs.length} opt-in FlowJo types)`),
    `README must state ${graphUnion.length} graph types (${pickerGraphs.length} pickers + ${flowGraphs.length} FlowJo)`,
  );
});

check("README analysis count matches the AnalysisType union", () => {
  ok(readme.includes(`**${analysisUnion.length} analyses**`), `README must state ${analysisUnion.length} analyses (the AnalysisType union)`);
});

check("README catalogue claim carries no unverifiable absolute", () => {
  ok(!readme.includes("all 56 analyses"), "README still claims an exact Prism 10 catalogue count with no in-repo ledger");
  ok(!readme.includes("has an equivalent here"), "README still claims every Prism 10 test/fit/model has an equivalent");
});

check("README parity figure matches What's New's own inventory", () => {
  ok(readme.includes(`${parityMax} of 470`), `README must state the ${parityMax} of 470 inventory figure`);
  ok(readme.includes(`${parityPct}%`), `README must state ${parityPct}% (${parityMax}/470)`);
  ok(!readme.includes("94.5%"), "README still states the stale 94.5% parity figure");
});

check("README palette, fixture, R-version and table-type counts match their registries", () => {
  ok(readme.includes(`${paletteCount} palettes`), `README must state ${paletteCount} palettes`);
  ok(readme.includes(`all ${fixtureCount} test fixtures`), `README must state all ${fixtureCount} pzfx round-trip fixtures`);
  ok(rVersion && readme.includes(`R ${rVersion}`), `README must name webR's R ${rVersion}`);
  ok(readme.includes("Eight table types"), "README must state eight table types");
  strictEqual(tableUnion.length, 8);
});

check("README MCP tool sentence matches the hint annotations", () => {
  const total = readOnly + mutating;
  ok(
    readme.includes(`It offers ${total} tools: ${readOnly} only read, ${mutating} that can change data or run actions`),
    `README must state ${total} tools (${readOnly} read-only, ${mutating} mutating)`,
  );
});

check("README prism-script line names only commands that exist", () => {
  ok(!readme.includes("ExportTIF/BMP/CSV/TXT"), "README still claims ExportCSV/ExportTXT script commands");
  ok(readme.includes("ExportTIF and ExportBMP are supported"), "README must name the supported script exports");
  const script = read("src/lib/prism-script.ts") + read("src/components/script-dialog.tsx");
  ok(script.includes("ExportTable"), "ExportTable (the CSV table export) must exist for the README sentence");
  ok(!script.includes("ExportCSV") && !script.includes("ExportTXT"), "no ExportCSV/ExportTXT command may exist behind the claim");
});

check("README check-count lower bound still holds when registrations are counted", () => {
  ok(readme.includes("over 2,100 checks"), "README must state the over-2,100 lower bound");
  ok(registeredChecks > 2100, `counted ${registeredChecks} registrations in checks.ts + tests/checks/`);
});

// ── AI starter prompt + Rust descriptions ─────────────────────────────
check("AI starter prompt graph count matches the picker list", () => {
  const prompt = read("src/lib/ai-prompt.ts");
  ok(prompt.includes(`${pickerGraphs.length} graph types, plus five flow graphs`), "starter prompt must state the picker graph count plus the five flow graphs");
  ok(prompt.includes(`${analysisUnion.length} analysis types`), "starter prompt must state the union analysis count");
  ok(!prompt.includes("54 graph types"), "starter prompt still states 54 graph types");
});

check("Rust arg descriptions state the union analysis count", () => {
  const args = read("src-tauri/src/mcp/args.rs");
  const occurrences = (args.match(/One of the \d+ analysis types/g) ?? []).length;
  strictEqual(occurrences, 2, "both analysis_type arg descriptions must carry the count");
  ok(args.includes(`One of the ${analysisUnion.length} analysis types`), `arg descriptions must say ${analysisUnion.length} analysis types`);
  ok(!args.includes(`One of the ${analysisUnion.length - 1} analysis types`), "arg descriptions still state the stale count");
});

check("no stale tool-count comment survives in the allowlist header", () => {
  ok(!read("src-tauri/src/mcp/settings.rs").includes("74 checkboxes"), "settings.rs still counts 74 checkboxes");
});

// ── ROADMAP ───────────────────────────────────────────────────────────
check("ROADMAP Track 15 does not claim the mcp tests are still one file", () => {
  ok(!roadmap.includes("it is still a single file"), "Track 15 present tense survived the Track 20 split");
  ok(roadmap.includes("was still a single file"), "Track 15 must say the single file in past tense");
});

check("ROADMAP module sizes match wc -l today", () => {
  const sized: [string, string][] = [
    ["src/stats/xy/nonlinear-regression.ts", "nonlinear-regression.ts"],
    ["src/stats/xy/nonlinear-helpers.ts", "nonlinear-helpers.ts"],
    ["src/stats/xy/nonlinear-global.ts", "nonlinear-global.ts"],
    ["src/stats/xy/nonlinear-fit.ts", "nonlinear-fit.ts"],
    ["src/stats/xy/nonlinear-models.ts", "nonlinear-models.ts"],
    ["src/stats/xy/nonlinear-options.ts", "nonlinear-options.ts"],
    ["src/lib/project-file.ts", "project-file.ts"],
    ["src/lib/project-file-params.ts", "project-file-params.ts"],
    ["src/store/project-tabs.ts", "project-tabs.ts"],
    ["src/store/use-document.ts", "use-document.ts"],
    ["src/store/document-helpers.ts", "document-helpers.ts"],
    ["src/store/document-import.ts", "document-import.ts"],
    ["src/lib/vector-export-svg.ts", "vector-export-svg.ts"],
    ["src-tauri/src/mcp/tests/readers.rs", "readers.rs"],
    ["src-tauri/src/mcp/tests/tools_and_jobs.rs", "tools_and_jobs.rs"],
    ["src-tauri/src/mcp/tests/http_smoke.rs", "http_smoke.rs"],
    ["src-tauri/src/mcp/tests/allowlist_and_settings.rs", "allowlist_and_settings.rs"],
    ["tests/checks.ts", "checks.ts"],
  ];
  const roadmapPlain = roadmap.replace(/`/g, "");
  for (const [rel] of sized) {
    ok(roadmapPlain.includes(`${fmt(lineCount(rel))} L`) || roadmapPlain.includes(`${fmt(lineCount(rel))} lines`), `ROADMAP must state ${rel} at ${fmt(lineCount(rel))} lines`);
  }
  const dispatch = [
    "src/store/mcp-dispatch.ts",
    "src/store/mcp-dispatch-analyses.ts",
    "src/store/mcp-dispatch-project.ts",
    "src/store/mcp-dispatch-tables.ts",
    "src/store/mcp-dispatch-types.ts",
  ].map(lineCount);
  const range = `${fmt(Math.min(...dispatch))}–${fmt(Math.max(...dispatch))}`;
  ok(roadmap.includes(range), `ROADMAP must state the mcp-dispatch range ${range}`);
});

// ── Site + What's New ─────────────────────────────────────────────────
check("site download page names the package version", () => {
  ok(read("site/index.html").includes(`Version ${pkg.version}`), `site must name Version ${pkg.version}`);
});

check("What's New newest entry names the package version", () => {
  const newest = whatsNew.match(/version:\s*"([^"]+)"/)?.[1];
  strictEqual(newest, pkg.version, "newest What's New entry must name package.json's version");
});

console.log(`\n${passed + failed} plane8 claims-audit pins: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
