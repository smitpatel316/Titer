/// <reference types="node" />
// 2.30.0 shell integration pin: the six app-state dialogs are reachable
// from real menus/panels with live state, not hub demo data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const read = (f: string) => readFileSync(f, "utf8");

check("selector kinds + shell mount for the four project-state dialogs", () => {
  const store = read("src/store/use-project-store.tsx");
  const shell = read("src/components/app-shell.tsx");
  for (const kind of ["r-script-export", "ro-crate", "redacted-diag", "office-relink"]) {
    assert.ok(store.includes(`{ kind: "${kind}" }`), `selector kind ${kind}`);
    assert.ok(shell.includes(`"${kind}"`), `shell lazy kind ${kind}`);
  }
  assert.ok(shell.includes("app-state-dialogs"));
});

check("wrapper feeds real project state and native save panels", () => {
  const w = read("src/components/app-state-dialogs.tsx");
  for (const base of ["r-script-dialog", "ro-crate-dialog", "redacted-diag-dialog", "office-relink-dialog"]) {
    assert.ok(w.includes(`./${base}`), `imports ${base}`);
  }
  assert.ok(w.includes("actions.get()"));
  assert.ok(w.includes("pickSavePath"));
  assert.ok(w.includes("inspectOfficeDocument"));
  assert.ok(w.includes("renderOfficeRelinkUpdates"));
  // R-script inputs come from analysis nodes + their parent table data.
  assert.ok(w.includes('node.type !== "analysis"'));
  assert.ok(w.includes("parent.data"));
});

check("menus reach every dialog", () => {
  const menu = read("src/app-menu.ts");
  for (const label of [
    "Inspect Word/PowerPoint Graphs",
    "Export RO-Crate Archive",
    "Export R Scripts",
    "Redacted Diagnostic Bundle",
  ]) {
    assert.ok(menu.includes(label), `menu ${label}`);
  }
});

check("script preview panel lives in Run Script with apply+effects", () => {
  const dlg = read("src/components/script-dialog.tsx");
  assert.ok(dlg.includes("./script-preview-panel"));
  assert.ok(dlg.includes("applyScript(nextDoc)"));
  assert.ok(dlg.includes("executeEffect(effect, nextDoc"));
});

check("hybrid export lives in the graph export panel with real renders", () => {
  const panel = read("src/views/graphs/format-panel.tsx");
  const view = read("src/views/graphs/graph-view.tsx");
  const exp = read("src/views/graphs/graph-export.ts");
  assert.ok(panel.includes("Hybrid SVG (dense points)"));
  assert.ok(view.includes("hybrid-export-dialog"));
  assert.ok(view.includes("renderHybridExportInputs"));
  assert.ok(exp.includes("exportShapeCount"));
});

console.log(`\n${passed}/${passed} checks passed.`);
