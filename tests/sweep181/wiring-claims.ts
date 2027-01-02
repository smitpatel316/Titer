// Sweep cycle 181 lane A pins (wiring / claims). UNRUN in-lane;
// drain wires test:sweep181 script, chain, and scoped leg.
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

check("registry = hub panel cases + dialog mounts = MCP cases/examples (1092, kind-consistent)", () => {
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const calc = src("src/lib/workbench-calculator.ts");
  const panelCases = new Set([...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]));
  const dialogMounts = new Set(
    [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]),
  );
  assert.equal(WORKBENCH_TOOLS.length, 1092);
  for (const tool of WORKBENCH_TOOLS) {
    if (tool.kind === "panel") assert.ok(panelCases.has(tool.id), `hub panel case missing ${tool.id}`);
    else assert.ok(dialogMounts.has(tool.id), `hub dialog mount missing ${tool.id}`);
    assert.ok(calc.includes(`case "${tool.id}":`), `MCP adapter missing ${tool.id}`);
    assert.ok(WORKBENCH_MCP_EXAMPLES[tool.id], `MCP example missing ${tool.id}`);
  }
});

check("every mode-bearing MCP example rejects an unknown mode", () => {
  // Sweep 181: noninferiority-tost, path-analysis, permutation-test
  // and seasonal-trend passed input.mode to their engines
  // unvalidated, so a typo silently computed the other branch
  // (path-analysis: serial fit with saturated df).
  for (const tool of WORKBENCH_TOOLS) {
    const example = WORKBENCH_MCP_EXAMPLES[tool.id] as Record<string, unknown>;
    if (!("mode" in example)) continue;
    const r = runWorkbenchCalculator(tool.id, {
      ...example,
      mode: "sweep181-nope",
    }) as { error?: string };
    assert.ok(
      r?.error?.includes("input.mode must be one of"),
      `${tool.id}: unknown mode must error, got ${JSON.stringify(r).slice(0, 200)}`,
    );
  }
});

check("whats-new 2.29.0 does not overclaim newness or a mode per calculator", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  // Sweep 184: scope to the 2.29.0 entry itself — slicing from the
  // top to 2.28.0 now spans four entries, and asserting the current
  // registry count there forced retro-editing the 2.32.0 entry.
  const entry = whatsNew.slice(
    whatsNew.indexOf('version: "2.29.0"'),
    whatsNew.indexOf('version: "2.28.0"'),
  );
  assert.ok(entry.includes("hub of 164 tools"));
  assert.ok(!entry.includes("84 calculators added since 2.28.0"));
  assert.ok(!entry.includes("with a mode per calculator"));
});

check("cap-registry small-input wording covers pasted panel text honestly", () => {
  const cap = src("src/lib/cap-registry.ts");
  assert.ok(cap.includes("text the user types/pastes"));
  assert.ok(cap.includes("declared in CAP_REGISTRY with a real cap"));
});

check("Prism RM-by-cols warns on an untransferred matched factor name", () => {
  const prism = src("src/lib/prism.ts");
  assert.ok(prism.includes("the matched factor name"));
  assert.ok(prism.includes('factorNames?.colFactor || "Group"'));
});

console.log(`\n${passed}/${passed} checks passed.`);
