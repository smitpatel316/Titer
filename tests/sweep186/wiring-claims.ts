// Sweep cycle 186 pins: Batches 100-103 (hub 352 -> 368) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// and the audit fixes (Begg tau-b, USP <905> stage-2 range rule,
// organ-chip geometry guard, O(n^2) caps) hold.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { computeBeggMazumdarTrimFill } from "../../src/stats/column/begg-mazumdar-trimfill";
import { computeBowleyMedcoupleSkew } from "../../src/stats/column/bowley-medcouple-skew";
import { computeDistanceCorrelation } from "../../src/stats/xy/distance-correlation-suite";
import { computeChipWallShear } from "../../src/lib/organ-chip-perfusion-calc";
import { computeUsp905AcceptanceValue } from "../../src/lib/inhaled-dry-powder-blending-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "bowley-medcouple-skew", "begg-mazumdar-trimfill", "cryoem-grid-blotting",
  "pk-accumulation-ss-index", "skillings-mack-blocks", "gini-inequality-suite",
  "spri-bead-cleanup", "protein-crystallization-screen",
  "distance-correlation-suite", "rosenbaum-sensitivity-bounds",
  "aav-vector-genome-titer", "plga-microsphere-depot",
  "van-elteren-stratified-wilcoxon", "quade-rank-ancova",
  "organ-chip-perfusion", "inhaled-dry-powder-blending",
];

check("registry = hub dispatch = MCP cases/examples (1052, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1052);
  assert.equal(new Set(ids).size, 1052);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 483, "hub panel cases");
  assert.equal(dialogMounts.length, 569, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1052, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1052, "MCP examples");
  // Lane A: counts alone let a duplicated case/mount displace an old
  // tool; pin full set-equality against the registry, split by kind.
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

check("mode typos in Batches 100-103 dialogs fail loudly", () => {
  // Lane A: guard against this check going vacuous if examples lose
  // their mode field — exactly the 8 new dialogs bear one.
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep186-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("sweep186 audit fixes hold", () => {
  // Begg tau-b: 4 concordant, 2 variance-tied pairs -> 4/sqrt(6*4).
  const tied = computeBeggMazumdarTrimFill({
    effects: [0.1, 0.2, 0.3, 0.4], ses: [0.1, 0.1, 0.2, 0.2],
  });
  assert.ok(tied.ok && tied.beggTau !== null && Math.abs(tied.beggTau - 4 / Math.sqrt(24)) < 1e-9, `tau-b ${tied.ok && tied.beggTau}`);
  // USP <905> stage 2: one unit below 75% of M fails despite AV <= 15.
  const units = [...Array(29).fill(100), 70];
  const usp = computeUsp905AcceptanceValue({ unitsPctLabel: units });
  assert.ok(usp.ok && usp.acceptanceValue <= 15 && !usp.passesStage1);
  // Organ-chip parallel-plate guard.
  assert.ok(!computeChipWallShear({ flowUlMin: 10, widthMm: 0.1, heightUm: 200 }).ok);
  // O(n^2) caps refuse instead of hanging.
  assert.ok(!computeBowleyMedcoupleSkew({ values: Array(2001).fill(1) }).ok);
  assert.ok(!computeDistanceCorrelation({
    x: Array(2001).fill(1), y: Array(2001).fill(2),
  }).ok);
});

check("lane A: quadratic/cubic MCP kernels cap input size", () => {
  const begg = runWorkbenchCalculator("begg-mazumdar-trimfill", {
    effects: Array(2001).fill(0.1), ses: Array(2001).fill(0.2),
  }) as { error?: string };
  assert.ok(begg.error && begg.error.includes("2000"), `begg cap: ${begg.error}`);
  const wide = runWorkbenchCalculator("skillings-mack-blocks", {
    blocks: [Array(201).fill(1), Array(201).fill(2), Array(201).fill(3)],
  }) as { error?: string };
  assert.ok(wide.error && wide.error.includes("200 treatments"), `skillings cap: ${wide.error}`);
  const cells = runWorkbenchCalculator("skillings-mack-blocks", {
    blocks: Array.from({ length: 501 }, () => Array(100).fill(1)),
  }) as { error?: string };
  assert.ok(cells.error && cells.error.includes("50000"), `skillings cells cap: ${cells.error}`);
});

console.log(`${passed}/4 sweep186 checks passed.`);
