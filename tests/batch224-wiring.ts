// Batch 224 pins: hub grows 920 -> 936 (adds 16; Batch 225 -> 952), registry = hub
// dialog mounts = MCP cases/examples set-equal, every new example
// computes, mode typos fail loudly, every dialog input is labeled.
// What's New history stays exactly as shipped (2.55.0 = 920;
// 2.56.0 = 936 shipped; Batch 227 grows the registry to 984 unreleased).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../src/lib/lab-workbench-registry";
import { runWorkbenchCalculator, WORKBENCH_MCP_EXAMPLES } from "../src/lib/workbench-calculator";

const NEW_TOOLS = [
  "incubation-total-duration-check",
  "cell-viability-percent-check",
  "dna-concentration-a260-check",
  "gel-run-distance-check",
  "volume-distribution-check",
  "elimination-rate-constant-check",
  "bioavailability-percent-check",
  "peak-trough-ratio-check",
  "pulse-pressure-check",
  "minute-ventilation-check",
  "water-intake-per-kg-check",
  "sleep-efficiency-percent-check",
  "f-ratio-variances-check",
  "degrees-freedom-two-sample-check",
  "sample-total-groups-check",
  "variance-mean-ratio-check"
];

assert.equal(WORKBENCH_TOOLS.length, 984);
assert.equal(968 + 16, WORKBENCH_TOOLS.length);
const ids = WORKBENCH_TOOLS.map((t) => t.id);
assert.equal(new Set(ids).size, 984);
const hub = readFileSync("src/components/lab-workbench-dialog.tsx", "utf8");
const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
const calc = readFileSync("src/lib/workbench-calculator.ts", "utf8");
const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
assert.equal(mcpCases.length, 984, "MCP adapter cases");
assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 984, "MCP examples");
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
  const bad = runWorkbenchCalculator(id, { ...example, mode: "batch224-nope" }) as { error?: string };
  assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  const dialog = readFileSync(`src/components/${id}-dialog.tsx`, "utf8");
  const inputs = [...dialog.matchAll(/<input /g)].length;
  const labels = [...dialog.matchAll(/<label /g)].length;
  const aria = [...dialog.matchAll(/aria-label=/g)].length;
  assert.ok(inputs > 0 && labels >= inputs && aria >= inputs, `${id} every input visibly labeled (${labels}/${inputs})`);
}
const whatsNew = readFileSync("src/lib/whats-new.ts", "utf8");
for (const claim of ["grows to 716 tools", "grows to 788 tools", "grows to 824 tools", "stays at 824 tools", "grows to 840 tools", "grows to 856 tools", "grows to 872 tools", "grows to 888 tools", "grows to 904 tools", "grows to 920 tools", "grows to 936 tools", "grows to 952 tools", "grows to 968 tools", "grows to 984 tools"])
  assert.ok(whatsNew.includes(claim), `whats-new history claim missing: ${claim}`);
assert.ok(whatsNew.includes('version: "2.56.0"'), "whats-new 2.56.0 entry ships the 936 claim");
assert.ok(whatsNew.includes('version: "2.57.0"'), "whats-new 2.57.0 entry ships the 952 claim");
assert.ok(whatsNew.includes('version: "2.58.0"'), "whats-new 2.58.0 entry ships the 968 claim");
assert.ok(whatsNew.includes('version: "2.59.0"'), "whats-new 2.59.0 entry ships the 984 claim");
assert.ok(whatsNew.includes('version: "2.55.0"'), "whats-new 2.55.0 entry ships the 920 claim");
assert.ok(whatsNew.includes('version: "2.54.0"'), "whats-new 2.54.0 entry ships the 904 claim");
console.log("ok   batch224 wiring tests passed (984 tools, adds 16)");
