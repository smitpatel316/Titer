// Sweep cycle 193 pins: Batches 124-127 (hub 448 -> 464) wiring is
// set-equal, every new MCP example computes, mode typos fail loudly,
// caps/finite/header guards hold, sweep192 audit stays chained.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { parseGroupValueText } from "../../src/stats/grouped/point-biserial-correlation";
import { parseNntText } from "../../src/stats/grouped/nnt-arr";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

const NEW_TOOLS = [
  "point-biserial-correlation", "a260-purity-ratios",
  "qtc-correction-bands", "qsofa-sirs-sepsis",
  "eta-omega-squared", "pcr-master-mix",
  "opioid-mme-bands", "charlson-comorbidity",
  "cohen-h-proportions", "bacterial-transformation-efficiency",
  "statin-intensity-bands", "mmse-moca-cognitive",
  "nnt-arr", "glucose-lactate-flux",
  "benzodiazepine-equivalents", "barthel-adl-bands",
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

check("mode typos in Batches 124-127 dialogs fail loudly", () => {
  const modeBearing = NEW_TOOLS.filter(
    (id) => "mode" in (WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
  );
  assert.equal(modeBearing.length, 8, "8 mode-bearing new examples");
  for (const id of NEW_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const bad = runWorkbenchCalculator(id, { ...example, mode: "sweep193-nope" }) as { error?: string };
    assert.ok(bad.error && bad.error.includes("mode"), `${id} mode typo must error`);
  }
});

check("new panel parsers refuse corrupt first rows; caps hold", () => {
  assert.ok(!parseGroupValueText("NaN,1\n0,2\n1,3\n1,4").ok, "point-biserial corrupt first row is not a header");
  assert.ok(!parseNntText("NaN,0.1").ok, "nnt corrupt first row is not a header");
  const capped = runWorkbenchCalculator("effective-sample-size-weights", {
    weights: Array.from({ length: 50001 }, () => 1),
  }) as { ok?: boolean };
  assert.equal(capped.ok, false, "ESS weights cap");
});

check("sweep192 audit and sweep191 stay wired; sweep193 is chained", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  assert.ok(pkg.scripts["test:sweep192"].includes("tests/sweep192/audit-fixes.ts"), "sweep192 chained");
  assert.ok(pkg.scripts.test.includes("test:sweep191"), "sweep191 in npm test chain");
  assert.ok(pkg.scripts.test.includes("test:sweep192"), "sweep192 in npm test chain");
  assert.ok(pkg.scripts.test.includes("test:sweep193"), "sweep193 in npm test chain");
  assert.ok(src("tests/checks.ts").includes('sweep193: "test:sweep193"'), "dirScripts knows sweep193");
});

console.log(`${passed}/4 sweep193 checks passed.`);
