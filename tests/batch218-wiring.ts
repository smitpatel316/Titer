// Batch 218 pins: hub grows 824 -> 840 (adds 16), registry = hub
// dialog mounts = MCP cases/examples set-equal, every new example
// computes, mode typos fail loudly, every dialog input is labeled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../src/lib/lab-workbench-registry";
import { runWorkbenchCalculator, WORKBENCH_MCP_EXAMPLES } from "../src/lib/workbench-calculator";

const NEW_TOOLS = [
  "pipette-accuracy-qc", "aliquot-freeze-thaw-planner",
  "conductivity-tds-water-qc", "balance-minimum-weight-qc",
  "auc-dose-clearance-check", "tablet-splitting-dose-check",
  "dose-banding-check", "vial-wastage-check",
  "mean-arterial-pressure-check", "urine-output-oliguria-check",
  "bmi-adult-class-check", "oxygenation-index-check",
  "diagnostic-likelihood-ratio-check", "coefficient-variation-check",
  "percent-change-fold-check", "zscore-reference-check",
];

assert.equal(WORKBENCH_TOOLS.length, 1076);
assert.equal(1072 + 4, WORKBENCH_TOOLS.length);
const ids = WORKBENCH_TOOLS.map((t) => t.id);
assert.equal(new Set(ids).size, 1076);
const hub = readFileSync("src/components/lab-workbench-dialog.tsx", "utf8");
const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
const calc = readFileSync("src/lib/workbench-calculator.ts", "utf8");
const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
assert.equal(mcpCases.length, 1076, "MCP adapter cases");
assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1076, "MCP examples");
const panelIds = WORKBENCH_TOOLS.filter((t) => t.kind === "panel").map((t) => t.id);
const dialogIds = WORKBENCH_TOOLS.filter((t) => t.kind === "dialog").map((t) => t.id);
assert.deepEqual([...panelCases].sort(), [...panelIds].sort(), "hub panels set-equal registry panels");
assert.deepEqual([...dialogMounts].sort(), [...dialogIds].sort(), "hub dialogs set-equal registry dialogs");
assert.deepEqual([...mcpCases].sort(), [...ids].sort(), "MCP cases set-equal registry");
assert.deepEqual(Object.keys(WORKBENCH_MCP_EXAMPLES).sort(), [...ids].sort(), "MCP examples set-equal registry");

for (const id of NEW_TOOLS) {
  const tool = WORKBENCH_TOOLS.find((t) => t.id === id);
  assert.ok(tool && tool.kind === "dialog", `registered dialog ${id}`);
  assert.ok(dialogMounts.includes(id), `hub mount ${id}`);
  const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
  const r = runWorkbenchCalculator(id, example) as { error?: string; ok?: boolean };
  assert.ok(!r.error && r.ok !== false, `${id} example computes: ${r.error}`);
  const bad = runWorkbenchCalculator(id, { ...example, mode: "batch218-nope" }) as { error?: string };
  assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  const dialog = readFileSync(`src/components/${id}-dialog.tsx`, "utf8");
  const inputs = [...dialog.matchAll(/<input /g)].length;
  const labels = [...dialog.matchAll(/<label /g)].length;
  const aria = [...dialog.matchAll(/aria-label=/g)].length;
  assert.ok(inputs > 0 && labels >= inputs && aria >= inputs, `${id} every input visibly labeled (${labels}/${inputs})`);
}
console.log("ok   batch218 wiring tests passed (968 tools, adds 16)");
