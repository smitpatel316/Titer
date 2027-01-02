// Sweep cycle 188 pins: Batches 108-111 (hub 384 -> 400) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// caps/finite guards hold, and the sweep187 drain (whats-new claims
// pin chained) stays in place.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { computeCliffDelta } from "../../src/stats/column/cliff-delta-vargha";
import { parseRankedSetText } from "../../src/stats/column/gsea-enrichment-score";
import { computeQ3dLimit } from "../../src/lib/ich-q3d-elemental-pde-calc";
import { computeSuv } from "../../src/lib/pet-suv-percist-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "pet-peese-meta", "mendelian-randomization-ivw",
  "ich-q3d-elemental-pde", "cleaning-validation-maco",
  "rubin-mi-pooling", "cliff-delta-vargha",
  "filter-integrity-test", "viral-clearance-lrv",
  "breusch-pagan-white", "jarque-bera-normality",
  "hba1c-eag-gmi", "egfr-ckdepi",
  "gsea-enrichment-score", "deseq-median-ratio",
  "her2-fish-ratio", "pet-suv-percist",
];

check("registry = hub dispatch = MCP cases/examples (1008, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1008);
  assert.equal(new Set(ids).size, 1008);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^\"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^\"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 453, "hub panel cases");
  assert.equal(dialogMounts.length, 555, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^\"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1008, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1008, "MCP examples");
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

check("mode typos in Batches 108-111 dialogs fail loudly", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep188-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("caps, finite guards and header-swallow refusals hold", () => {
  assert.ok(!computeCliffDelta({
    a: Array.from({ length: 8400 }, (_, i) => i),
    b: Array.from({ length: 8400 }, (_, i) => i),
  }).ok, "cliff-delta pairwise cap");
  assert.ok(!computeQ3dLimit({ dailyDoseG: 1e-308, pdeUgDay: 1e308 }).ok, "q3d finite guard");
  assert.ok(!computeSuv({ activityKbqMl: 1e308, injectedMbq: 1e-308, weightKg: 1e308 }).ok, "suv finite guard");
  assert.ok(!parseRankedSetText("NaN,1\n4,1\n3,1\n2,0\n1,0\n0,0\n-1,0\n-2,0\n-3,0\n-4,0").ok, "corrupt first row is not a header");
});

check("sweep187 drain stays wired", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  assert.ok(pkg.scripts["test:sweep187"].includes("tests/sweep187/wiring-claims.ts"), "sweep187 wiring chained");
  assert.ok(pkg.scripts["test:sweep187"].includes("tests/sweep187/whats-new-claims.ts"), "sweep187 whats-new claims chained");
  assert.ok(pkg.scripts["test"].includes("test:sweep188"), "sweep188 in npm test chain");
});

console.log(`${passed}/4 sweep188 checks passed.`);
