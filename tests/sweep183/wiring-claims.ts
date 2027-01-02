// Sweep cycle 183 lane A pins (wiring / claims / gate). UNRUN in-lane
// (code-reading only); drain wires test:sweep183 script, chain, and
// scoped leg. Checks 1-3 guard the window's end state (228 tools,
// Batch 56 modes, gate completeness); checks 4-6 pin this lane's
// fixes (redacted-diag error log, RO-Crate verify reachability,
// whats-new R-script wording).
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

check("registry = hub dispatch = MCP cases/examples (1008, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.equal(ids.length, 1008);
  assert.equal(new Set(ids).size, 1008);
  const byCategory = new Map<string, number>();
  for (const tool of WORKBENCH_TOOLS) {
    byCategory.set(tool.category, (byCategory.get(tool.category) ?? 0) + 1);
  }
  assert.equal(byCategory.get("Pharmacology & Assays"), 218);
  assert.equal(byCategory.get("Molecular & Wet Lab"), 266);
  assert.equal(byCategory.get("Clinical & Method Comparison"), 173);
  assert.equal(byCategory.get("Statistics & Power"), 295);
  assert.equal(byCategory.get("Publishing & QC"), 56);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panelCases.length, 453, "hub panel cases");
  assert.equal(dialogMounts.length, 555, "hub dialog mounts");
  const calc = src("src/lib/workbench-calculator.ts");
  const mcpCases = [...calc.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  assert.equal(mcpCases.length, 1008, "MCP adapter cases");
  assert.equal(Object.keys(WORKBENCH_MCP_EXAMPLES).length, 1008, "MCP examples");
  for (const tool of WORKBENCH_TOOLS) {
    if (tool.kind === "panel") assert.ok(panelCases.includes(tool.id), `hub panel ${tool.id}`);
    else assert.ok(dialogMounts.includes(tool.id), `hub dialog ${tool.id}`);
    assert.ok(mcpCases.includes(tool.id), `MCP case ${tool.id}`);
    assert.ok(WORKBENCH_MCP_EXAMPLES[tool.id], `MCP example ${tool.id}`);
  }
});

check("Batch 56 four are wired and their mode/method typos fail loudly", () => {
  for (const id of ["mantel-matrix", "empirical-bayes", "transfection-ddct", "buffer-ionic-strength"]) {
    const r = runWorkbenchCalculator(id, WORKBENCH_MCP_EXAMPLES[id]) as {
      error?: string;
      ok?: boolean;
    };
    assert.ok(!r.error && r.ok !== false, `${id} example must compute: ${r.error}`);
  }
  const badMode = runWorkbenchCalculator("transfection-ddct", {
    ...WORKBENCH_MCP_EXAMPLES["transfection-ddct"],
    mode: "sideways",
  }) as { error?: string };
  assert.ok(badMode.error?.includes("mode"), `transfection mode typo: ${JSON.stringify(badMode)}`);
  const badBuffer = runWorkbenchCalculator("buffer-ionic-strength", {
    ...WORKBENCH_MCP_EXAMPLES["buffer-ionic-strength"],
    mode: "sideways",
  }) as { error?: string };
  assert.ok(badBuffer.error?.includes("mode"), `buffer mode typo: ${JSON.stringify(badBuffer)}`);
  const badMethod = runWorkbenchCalculator("mantel-matrix", {
    ...WORKBENCH_MCP_EXAMPLES["mantel-matrix"],
    method: "sideways",
  }) as { error?: string; ok?: boolean };
  assert.ok(
    badMethod.ok === false && badMethod.error?.includes("method"),
    `mantel method typo: ${JSON.stringify(badMethod)}`,
  );
});

check("every chained test:* script has a scoped-gate leg; Batch 56 parsers declared", () => {
  const pkg = JSON.parse(src("package.json")) as { scripts: Record<string, string> };
  const chained = [...pkg.scripts.test.matchAll(/npm run (test:[\w-]+)/g)].map((m) => m[1]);
  const gate = src("scripts/scoped-gate.mjs");
  const legged = new Set(
    [...gate.matchAll(/\["[^"]+", \[npm, "run", "(test:[\w-]+)"\]\]/g)].map((m) => m[1]),
  );
  for (const name of chained) {
    assert.ok(legged.has(name), `chained ${name} has no scoped-gate leg`);
    assert.ok(pkg.scripts[name], `chained ${name} is not a package.json script`);
  }
  for (const name of [
    "test:sweep181",
    "test:sweep182",
    "test:app-state-dialogs",
    "test:mantel-matrix-test",
    "test:empirical-bayes-shrinkage",
    "test:transfection-ddct-calc",
    "test:buffer-ionic-strength-calc",
  ]) {
    assert.ok(chained.includes(name), `${name} must be chained in npm test`);
    assert.ok(legged.has(name), `${name} must have a scoped-gate leg`);
  }
  const cap = src("src/lib/cap-registry.ts");
  for (const parser of [
    "src/stats/multiple/mantel-matrix-test.ts:parseStrictFinite",
    "src/stats/multiple/mantel-matrix-test.ts:parseMatrixText",
    "src/stats/multiple/empirical-bayes-shrinkage.ts:parseStrictFinite",
    "src/stats/multiple/empirical-bayes-shrinkage.ts:parseEstimateText",
    "src/lib/transfection-ddct-calc.ts:parseStrictFinite",
    "src/lib/buffer-ionic-strength-calc.ts:parseStrictFinite",
    "src/lib/buffer-ionic-strength-calc.ts:parseIonText",
  ]) {
    assert.ok(cap.includes(`"${parser}"`), `cap-registry must declare ${parser}`);
  }
});

check("redacted-diag shell feeds the real error log, not a hard-coded empty array", () => {
  const wrapper = src("src/components/app-state-dialogs.tsx");
  assert.ok(wrapper.includes("mcpErrorLog()"), "wrapper must read the seq-452 error log");
  assert.ok(wrapper.includes("errorLog: errorLogLines"), "dialog input must carry the loaded lines");
  assert.ok(!wrapper.includes("errorLog: []"), "hard-coded empty errorLog is the sweep-183 bug");
  // Local-only / title-carrying fields must not be forwarded.
  assert.ok(!wrapper.includes("e.extended"), "extended detail is local-only, never bundled");
  assert.ok(!wrapper.includes("e.action"), "action can carry the project title");
});

check("RO-Crate dialog is reachable from an empty project (verify tab)", () => {
  const menu = src("src/app-menu.ts");
  const at = menu.indexOf('text: "Export RO-Crate Archive…"');
  assert.ok(at >= 0, "RO-Crate menu item");
  const item = menu.slice(at, menu.indexOf("},", at));
  assert.ok(
    !item.includes("enabled:"),
    `RO-Crate item must not be gated on project contents: ${item}`,
  );
  assert.ok(item.includes('kind: "ro-crate"'), "RO-Crate item opens the dialog");
});

check("whats-new 2.30.0 does not claim R scripts for unsupported analyses", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  assert.ok(
    !whatsNew.includes("writes every analysis as a standalone reproducible R script"),
    "unsupported analyses are refused by buildProjectRScripts; the claim must say so",
  );
  assert.ok(whatsNew.includes("unsupported analyses are marked"), "honest R-script wording");
  assert.ok(whatsNew.includes("hub of 180 tools"), "2.31.0 hub count");
  assert.ok(whatsNew.includes("hub of 176 tools"), "2.30.0 hub count");
});

console.log(`\n${passed}/${passed} checks passed.`);
