/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  invalidTokensMessage,
  parseStrictNumber,
  parseStrictNumberList,
} from "../src/lib/strict-numeric-list";
import {
  WORKBENCH_CATEGORIES,
  WORKBENCH_TOOLS,
  searchWorkbenchTools,
} from "../src/lib/lab-workbench-registry";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("registry has 63 unique tools covering all 5 categories", () => {
  assert.equal(WORKBENCH_TOOLS.length, 63);
  const ids = new Set(WORKBENCH_TOOLS.map((t) => t.id));
  assert.equal(ids.size, 63);
  // Sweep 176 C1/A1/B3: the previously orphaned panels and registry
  // omissions are registered.
  for (const id of [
    "elisa-4pl",
    "dose-response-quick",
    "qpcr-ddct",
    "western-blot",
    "plate-layout",
    "km-logrank",
    "meta-diagnostics",
    "volcano-hits",
    "plate-qc",
  ]) {
    assert.ok(ids.has(id), `missing workbench tool ${id}`);
  }
  const byCategory = new Map<string, number>();
  for (const tool of WORKBENCH_TOOLS) {
    byCategory.set(tool.category, (byCategory.get(tool.category) ?? 0) + 1);
  }
  assert.equal(byCategory.get("Pharmacology & Assays"), 11);
  assert.equal(byCategory.get("Molecular & Wet Lab"), 15);
  assert.equal(byCategory.get("Clinical & Method Comparison"), 6);
  assert.equal(byCategory.get("Statistics & Power"), 26);
  assert.equal(byCategory.get("Publishing & QC"), 5);
  for (const cat of WORKBENCH_CATEGORIES) {
    assert.ok(WORKBENCH_TOOLS.some((t) => t.category === cat), `missing category ${cat}`);
  }
});

check("search filters by multi-token keywords and category accurately", () => {
  const byQuery = searchWorkbenchTools("delong roc");
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0]!.id, "roc-cutoff");

  const byCat = searchWorkbenchTools("", "Molecular & Wet Lab");
  assert.equal(byCat.length, 15);
  assert.ok(byCat.every((t) => t.category === "Molecular & Wet Lab"));

  const none = searchWorkbenchTools("nonexistent-xyz-token");
  assert.equal(none.length, 0);
});

check("sweep176 C1: every registry tool is dispatched by the hub and reachable from the menu", () => {
  const hub = readFileSync("src/components/lab-workbench-dialog.tsx", "utf8");
  for (const tool of WORKBENCH_TOOLS) {
    assert.ok(
      hub.includes(`"${tool.id}"`),
      `hub does not dispatch registered tool ${tool.id}`,
    );
  }
  assert.ok(hub.includes("Search ${WORKBENCH_TOOLS.length} tools"));
  const menu = readFileSync("src/app-menu.ts", "utf8");
  assert.ok(menu.includes("Scientific Workbench & Calculators…"));
  assert.ok(menu.includes('openSelector({ kind: "lab-workbench" })'));
  const store = readFileSync("src/store/use-project-store.tsx", "utf8");
  assert.ok(store.includes('| { kind: "lab-workbench" }'));
  const shell = readFileSync("src/components/app-shell.tsx", "utf8");
  assert.ok(shell.includes("LabWorkbenchDialog"));
  assert.ok(shell.includes('keepMounted(selector?.kind === "lab-workbench", "lab-workbench")'));
  assert.ok(shell.includes('createTableWithData("column", table, name)'));
});

check("sweep176 C4: strict numeric parsing never drops tokens or coerces blank to 0", () => {
  assert.deepEqual(parseStrictNumberList("980, abc, 1010; 1e3"), {
    values: [980, 1010, 1000],
    invalid: ["abc"],
  });
  assert.equal(parseStrictNumber(""), null);
  assert.equal(parseStrictNumber("   "), null);
  assert.equal(parseStrictNumber("0"), 0);
  assert.equal(parseStrictNumber("nope"), null);
  assert.ok(invalidTokensMessage(["abc"], "Values")?.includes("abc"));
  assert.equal(invalidTokensMessage([], "Values"), null);
});

check("sweep176 C1/C19: whats-new and AI-connections counts agree with source", () => {
  const whatsNew = readFileSync("src/lib/whats-new.ts", "utf8");
  assert.ok(whatsNew.includes(`hub of ${WORKBENCH_TOOLS.length} tools`));
  assert.ok(!whatsNew.includes("not yet reachable from the Analyze picker"));
  const totalMatch = whatsNew.match(/(\d+) MCP tools, (\d+) on by default/);
  assert.ok(totalMatch, "whats-new MCP count claim missing");
  const ai = readFileSync("src/components/ai-connections-dialog.tsx", "utf8");
  assert.ok(ai.includes(`(${totalMatch[2]} tools)`));
  const split = ai.match(/There are (\d+) read-only and (\d+) that can change data/);
  assert.ok(split, "AI connections read/write count claim missing");
  assert.equal(Number(split[1]) + Number(split[2]), Number(totalMatch[1]));
});

console.log(`\n${passed}/${passed} checks passed.`);
