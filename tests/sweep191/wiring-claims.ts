// Sweep cycle 191 pins: Batches 120-123 (hub 432 -> 448) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// caps/finite/header guards hold, sweep189 drain stays chained.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { parseObservedPredictedText } from "../../src/stats/xy/prediction-error-metrics";
import { parseCountMatrixText } from "../../src/stats/grouped/mutual-information-contingency";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "prediction-error-metrics", "seahorse-ocr-bioenergetics",
  "cleanroom-iso-class", "news2-early-warning",
  "mutual-information-contingency", "dna-library-molarity",
  "pkpd-target-attainment", "liver-fibrosis-scores",
  "effective-sample-size-weights", "cfse-division-index",
  "insulin-tdd-rules", "phq9-gad7-severity",
  "partial-correlation-r", "annexin-v-apoptosis-quadrants",
  "acetaminophen-rumack-matthew", "abcd2-hasbled-caprini",
];

check("registry = hub dispatch = MCP cases/examples (1016, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1016);
  assert.equal(new Set(ids).size, 1016);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 465, "hub panel cases");
  assert.equal(dialogMounts.length, 551, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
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

check("mode typos in Batches 120-123 dialogs fail loudly", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep191-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("new panel parsers refuse corrupt first rows; caps hold", () => {
  assert.ok(!parseObservedPredictedText("NaN,1\n1,3").ok, "prediction corrupt first row is not a header");
  assert.ok(!parseCountMatrixText("NaN,0\n0,10").ok, "mutual-info corrupt first row is not a header");
  const capped = runWorkbenchCalculator("effective-sample-size-weights", {
    weights: Array.from({ length: 50001 }, () => 1),
  }) as { ok?: boolean };
  assert.equal(capped.ok, false, "ESS weights cap");
});

check("sweep189 drain and sweep190 stay wired; sweep191 is chained", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  for (const f of ["wiring-claims", "lab112-119", "stats112-115", "stats116-119", "sweep188-drain-audit"]) {
    assert.ok(pkg.scripts["test:sweep189"].includes(`tests/sweep189/${f}.ts`), `sweep189 ${f} chained`);
  }
  assert.ok(pkg.scripts.test.includes("test:sweep190"), "sweep190 in npm test chain");
  assert.ok(pkg.scripts.test.includes("test:sweep191"), "sweep191 in npm test chain");
  assert.ok(src("tests/checks.ts").includes('sweep191: "test:sweep191"'), "dirScripts knows sweep191");
});

console.log(`${passed}/4 sweep191 checks passed.`);
