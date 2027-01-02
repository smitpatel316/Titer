// Sweep cycle 190 pins: Batches 116-119 (hub 416 -> 432) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// caps/finite/header guards hold, sweep188 drain stays chained.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { parseXyText } from "../../src/stats/column/theil-sen-slope";
import { parseEffectsText } from "../../src/stats/column/meta-heterogeneity-i2";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "theil-sen-slope", "chip-qpcr-percent-input",
  "hplc-resolution-plates", "glasgow-coma-scale",
  "jonckheere-terpstra-trend", "dna-fragment-size-profile",
  "inhaler-dose-uniformity", "cha2ds2-vasc-risk",
  "dagostino-pearson-omnibus", "plasmid-supercoil-fraction",
  "tablet-coating-weight-gain", "curb65-pneumonia-score",
  "meta-heterogeneity-i2", "antibody-titration-stain-index",
  "photostability-ich-q1b", "wells-dvt-score",
];

check("registry = hub dispatch = MCP cases/examples (1124, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1124);
  assert.equal(new Set(ids).size, 1124);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 511, "hub panel cases");
  assert.equal(dialogMounts.length, 613, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1124, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1124, "MCP examples");
  const panelIds = WORKBENCH_TOOLS.filter((t) => t.kind === "panel").map((t) => t.id);
  const dialogIds = WORKBENCH_TOOLS.filter((t) => t.kind === "dialog").map((t) => t.id);
  assert.deepEqual([...panelCases].sort(), [...panelIds].sort(), "hub panel cases set-equal registry panels");
  assert.deepEqual([...dialogMounts].sort(), [...dialogIds].sort(), "hub dialog mounts set-equal registry dialogs");
  assert.deepEqual([...mcpCases].sort(), [...ids].sort(), "MCP cases set-equal registry");
  assert.deepEqual(Object.keys(WORKBENCH_MCP_EXAMPLES).sort(), [...ids].sort(), "MCP examples set-equal registry");
  for (const id of NEW_TOOLS) {
    const tool = WORKBENCH_TOOLS.find((t) => t.id === id);
    assert.ok(tool, `registered ${id}`);
    if (tool.kind === "panel") assert.ok(panelCases.includes(id), `hub panel ${id}`);
    else assert.ok(dialogMounts.includes(id), `hub dialog ${id}`);
    assert.ok(mcpCases.includes(id), `MCP case ${id}`);
    const r = runWorkbenchCalculator(id, WORKBENCH_MCP_EXAMPLES[id]) as { error?: string; ok?: boolean };
    assert.ok(!r.error && r.ok !== false, `${id} example computes: ${r.error}`);
  }
});

check("mode typos in Batches 116-119 dialogs fail loudly", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep190-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("new panel parsers refuse corrupt first rows; caps hold", () => {
  assert.ok(!parseXyText("NaN,1\n1,3\n2,5").ok, "Theil-Sen corrupt first row is not a header");
  assert.ok(!parseEffectsText("NaN,0.1\n0.5,0.15").ok, "meta corrupt first row is not a header");
  const capped = runWorkbenchCalculator("theil-sen-slope", {
    points: Array.from({ length: 491 }, (_, i) => ({ x: i, y: i })),
  }) as { ok?: boolean };
  assert.equal(capped.ok, false, "Theil-Sen pairwise cap");
});

check("sweep188 drain and sweep189 stay wired; sweep190 is chained", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  for (const f of ["lab-d", "lab-e", "stats104-107", "stats108-111", "whats-new-escape"]) {
    assert.ok(pkg.scripts["test:sweep188"].includes(`tests/sweep188/${f}.ts`), `sweep188 ${f} chained`);
  }
  assert.ok(pkg.scripts.test.includes("test:sweep189"), "sweep189 in npm test chain");
  assert.ok(pkg.scripts.test.includes("test:sweep190"), "sweep190 in npm test chain");
});

console.log(`${passed}/4 sweep190 checks passed.`);
