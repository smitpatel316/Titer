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

check("registry has 22 unique tools covering all 5 categories", () => {
  assert.equal(WORKBENCH_TOOLS.length, 22);
  const ids = new Set(WORKBENCH_TOOLS.map((t) => t.id));
  assert.equal(ids.size, 22);
  for (const cat of WORKBENCH_CATEGORIES) {
    assert.ok(WORKBENCH_TOOLS.some((t) => t.category === cat), `missing category ${cat}`);
  }
});

check("search filters by multi-token keywords and category accurately", () => {
  const byQuery = searchWorkbenchTools("delong roc");
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0]!.id, "roc-cutoff");

  const byCat = searchWorkbenchTools("", "Molecular & Wet Lab");
  assert.equal(byCat.length, 5);
  assert.ok(byCat.every((t) => t.category === "Molecular & Wet Lab"));

  const none = searchWorkbenchTools("nonexistent-xyz-token");
  assert.equal(none.length, 0);
});

console.log(`\n${passed}/2 checks passed.`);
