// Sweep cycle 187 pins: Batches 104-107 (hub 368 -> 384) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// caps/finite guards hold, and the sweep186 drain fixes (RSABE proxy
// wording, all lane pins chained) stay in place.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { computeRepeatedMedian, parseXyRowsText } from "../../src/stats/xy/repeated-median-regression";
import { computeBoschloo } from "../../src/stats/contingency/boschloo-exact-test";
import { computeHydrogelCrosslink } from "../../src/lib/hydrogel-swelling-mesh-calc";
import { computeExosomeConcentration } from "../../src/lib/exosome-isolation-yield-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "cuzick-trend-test", "repeated-median-regression",
  "hydrogel-swelling-mesh", "autoclave-f0-lethality",
  "bray-curtis-jaccard-dissimilarity", "huber-biweight-location",
  "bioprinting-extrusion-flow", "endotoxin-mvd-lal",
  "boschloo-exact-test", "additive-interaction-reri",
  "frap-recovery-diffusion", "residual-solvent-pde-limit",
  "total-deviation-index", "measurement-uncertainty-gum",
  "calcium-imaging-dff", "exosome-isolation-yield",
];

check("registry = hub dispatch = MCP cases/examples (1016, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1016);
  assert.equal(new Set(ids).size, 1016);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^\"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^\"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 465, "hub panel cases");
  assert.equal(dialogMounts.length, 551, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^\"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1016, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1016, "MCP examples");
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

check("mode typos in Batches 104-107 dialogs fail loudly", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep187-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("caps, finite guards and header-swallow refusals hold", () => {
  assert.ok(!computeRepeatedMedian({
    x: Array.from({ length: 465 }, (_, i) => i),
    y: Array.from({ length: 465 }, (_, i) => i),
  }).ok, "repeated-median O(n^2) cap");
  assert.ok(!computeBoschloo({ a: 101, b: 0, c: 1, d: 1 }).ok, "boschloo group cap");
  assert.ok(!computeHydrogelCrosslink({ shearModulusPa: 1e308, tempK: 1e-308 }).ok, "hydrogel finite guard");
  assert.ok(!computeExosomeConcentration({ measuredPerMl: 1e308, dilutionFactor: 1e308 }).ok, "exosome finite guard");
  assert.ok(!parseXyRowsText("NaN,3\n2,5\n3,7\n4,9").ok, "corrupt first row is not a header");
});

check("sweep186 drain fixes stay wired", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  for (const lane of ["wiring-claims", "stats-b", "stats-c", "lab-d", "lab-e"]) {
    assert.ok(pkg.scripts["test:sweep186"].includes(`tests/sweep186/${lane}.ts`), `sweep186 ${lane} chained`);
  }
  const dialog = src("src/components/bioequivalence-rsabe-dialog.tsx");
  assert.ok(dialog.includes("PROXY PASS (not FDA RSABE bound)"), "RSABE dialog proxy wording");
});

console.log(`${passed}/4 sweep187 checks passed.`);
