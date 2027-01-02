// Sweep cycle 185 lane A pins (wiring / claims). UNRUN in-lane
// (code-reading only); drain wires test:sweep185 script, chain, and
// scoped leg. Guards: 352 set-equal wiring, and non-mode enum typos
// in Batches 69-99 MCP-reachable engines failing loudly instead of
// silently computing the other branch.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

check("registry = hub dispatch = MCP cases/examples (1104, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1104);
  assert.equal(new Set(ids).size, 1104);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 509, "hub panel cases");
  assert.equal(dialogMounts.length, 595, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1104, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1104, "MCP examples");
  for (const tool of WORKBENCH_TOOLS) {
    if (tool.kind === "panel") assert.ok(panelCases.includes(tool.id), `hub panel ${tool.id}`);
    else assert.ok(dialogMounts.includes(tool.id), `hub dialog ${tool.id}`);
    assert.ok(mcpCases.includes(tool.id), `MCP case ${tool.id}`);
    assert.ok(WORKBENCH_MCP_EXAMPLES[tool.id], `MCP example ${tool.id}`);
  }
});

check("non-mode enum typos in new engines fail loudly, examples compute", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["ocular-intravitreal-pk", { species: "sweep185-nope" }, "species"],
    ["pk-noncompartmental-mrt", { route: "sweep185-nope" }, "route"],
    ["farrington-manning-ni", { metric: "sweep185-nope" }, "metric"],
    ["farrington-manning-ni", { hypothesis: "sweep185-nope" }, "hypothesis"],
    ["sanger-sequencing-prep", { templateType: "sweep185-nope" }, "templateType"],
    ["pka-henderson-solubility", { ionType: "sweep185-nope" }, "ionType"],
  ];
  for (const [id, patch, field] of cases) {
    const good = runWorkbenchCalculator(id, WORKBENCH_MCP_EXAMPLES[id]) as {
      error?: string;
      ok?: boolean;
    };
    assert.ok(!good.error && good.ok !== false, `${id} example must compute: ${good.error}`);
    const bad = runWorkbenchCalculator(id, {
      ...(WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>),
      ...patch,
    }) as { error?: string; ok?: boolean };
    assert.ok(
      bad.ok === false && bad.error?.includes(field),
      `${id} ${field} typo must error, got ${JSON.stringify(bad).slice(0, 200)}`,
    );
  }
});

console.log(`\n${passed}/${passed} checks passed.`);
