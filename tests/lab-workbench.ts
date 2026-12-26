import assert from "node:assert/strict";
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

check("registry has 30 unique tools covering all 5 categories", () => {
  assert.equal(WORKBENCH_TOOLS.length, 30);
  const ids = new Set(WORKBENCH_TOOLS.map((t) => t.id));
  assert.equal(ids.size, 30);
  for (const cat of WORKBENCH_CATEGORIES) {
    assert.ok(WORKBENCH_TOOLS.some((t) => t.category === cat), `missing category ${cat}`);
  }
});

check("search filters by multi-token keywords and category accurately", () => {
  const byQuery = searchWorkbenchTools("delong roc");
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0]!.id, "roc-cutoff");

  const byCat = searchWorkbenchTools("", "Molecular & Wet Lab");
  assert.equal(byCat.length, 7);
  assert.ok(byCat.every((t) => t.category === "Molecular & Wet Lab"));

  const none = searchWorkbenchTools("nonexistent-xyz-token");
  assert.equal(none.length, 0);
});

// Sweep 178 wiring pin (D1/A1/B1/C1): the 8 panels/dialogs that landed
// zero-caller in #645-#652 must stay registered (hence reachable from the
// hub catalog) with the kind the hub mounts them by.
check("sweep 178 tools are registered with hub kinds and searchable", () => {
  const expected: Record<string, "panel" | "dialog"> = {
    "paired-proportions": "panel",
    "assumption-diagnostics": "panel",
    "pk-dosing": "panel",
    "cloning-calculator": "dialog",
    "nonparam-rank": "panel",
    "calibration-lod": "panel",
    "reliability-suite": "panel",
    "bench-biophysics": "dialog",
  };
  for (const [id, kind] of Object.entries(expected)) {
    const tool = WORKBENCH_TOOLS.find((t) => t.id === id);
    assert.ok(tool, `missing workbench tool ${id}`);
    assert.equal(tool.kind, kind, `${id} kind`);
    assert.ok(
      searchWorkbenchTools(tool.title).some((t) => t.id === id),
      `${id} not searchable by title`,
    );
  }
});

console.log(`\n${passed}/3 checks passed.`);
