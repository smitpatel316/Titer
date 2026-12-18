/// <reference types="node" />
// Sweep 140 lane C pins (store-ui): window e2fc5b48..23729c29.
// Run: node --import tsx tests/sweep140/store-ui.ts
// Pins unrun at lane time — full gate owed at drain.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pointKeyOf } from "../../src/lib/columns";
import { followTable } from "../../src/store/references";
import type { ProjectNode } from "../../src/store/types";
import {
  clearUnifiedSelection,
  getUnifiedSelection,
  setUnifiedFromGraph,
} from "../../src/store/unified-selection";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── Grid Escape must not swallow the next publish ────────────────────
// The publish effect keys on the row span only. Arming suppressPublish
// for a single-row, multi-column Escape collapse (rows unchanged, so
// the effect never re-runs to consume it) swallowed the next genuine
// row-selection publish — graphs kept ringing the pre-Escape rows.
test("grid Escape arms suppressPublish only on a row-span collapse", () => {
  const grid = read("src/views/tables/grid.tsx");
  assert.ok(grid.includes("if (range.r0 !== range.r1) suppressPublish.current = true"));
  assert.ok(!grid.includes("range.c0 !== range.c1) suppressPublish"));
});

// ── An empty graph publish clears only its exact scope ───────────────
// A duplicated project tab keeps node ids, so graphId alone does not
// identify the publishing selection across tabs/tables.
test("empty graph publish from another tab does not clear the selection", () => {
  clearUnifiedSelection();
  setUnifiedFromGraph({ tabId: "tab-1", tableId: "t1", graphId: "g1" }, [pointKeyOf("A", 1)]);
  setUnifiedFromGraph({ tabId: "tab-2", tableId: "t1", graphId: "g1" }, []);
  assert.equal(getUnifiedSelection().origin, "graph", "other tab's empty publish is not ours to clear");
  setUnifiedFromGraph({ tabId: "tab-1", tableId: "t2", graphId: "g1" }, []);
  assert.equal(getUnifiedSelection().origin, "graph", "other table's empty publish likewise");
  setUnifiedFromGraph({ tabId: "tab-1", tableId: "t1", graphId: "g1" }, []);
  assert.equal(getUnifiedSelection().origin, null, "the exact scope still clears");
});

// ── Rename lookup must not resolve through Object.prototype ──────────
// A group/column named "toString"/"constructor" that was NOT renamed
// resolved to the inherited function, corrupting ref-band groups and
// every other name followTable carries.
test("followTable leaves prototype-named groups/columns alone unless renamed", () => {
  const node = {
    id: "g",
    type: "graph",
    name: "G",
    parentId: null,
    graphOptions: {
      refLines: [{ band: { kind: "sd", group: "toString" } }],
      series: { constructor: {} },
    },
  } as unknown as ProjectNode;
  const same = followTable(node, { renamed: { Other: "Renamed" } }, ["Title", "toString"]);
  assert.equal(same.graphOptions?.refLines?.[0]?.band?.group, "toString");
  assert.deepEqual(Object.keys(same.graphOptions?.series ?? {}), ["constructor"]);
  const moved = followTable(node, { renamed: { toString: "Control" } }, ["Title", "Control"]);
  assert.equal(moved.graphOptions?.refLines?.[0]?.band?.group, "Control", "a real rename still follows");
});

// ── .xlsx plate grids preview as they import ─────────────────────────
// computeImport maps plate rows from xlsxRows too; the dialog gated
// detection to text offers, so an .xlsx plate previewed as the raw
// grid with no plate notice while the import placed one row per well.
test("import dialog detects/previews plate grids for xlsx offers", () => {
  const dialog = read("src/views/tables/import-dialog.tsx");
  assert.ok(dialog.includes("extractInfoSections(rawRows, choices).dataRows"), "xlsx rows extracted like computeImport");
  assert.ok(dialog.includes("detectPlateGrid(plateRows)"));
  assert.ok(dialog.includes("applyPlateToRows(plateRows).rows"));
  assert.ok(!dialog.includes("isXlsx || offer.text === null ? null : detectPlateGrid"));
});

// ── Gallery print cleanup survives a missing afterprint ──────────────
// printDocument resolves on its timeout when afterprint never fires;
// cleanup registered only on afterprint left the print-only sheet and
// its hide-everything-else print CSS in the DOM, hijacking the next
// ordinary print.
test("gallery print cleans up in finally, not only on afterprint", () => {
  const gallery = read("src/components/gallery-view.tsx");
  const at = gallery.indexOf("await printDocument();");
  assert.ok(at > 0 && gallery.slice(at, at + 600).includes("} finally {"), "cleanup runs on timeout/throw too");
});

// ── Menu Print surfaces a throwing print() ───────────────────────────
test("app-menu Print catches printDocument rejection", () => {
  const menu = read("src/app-menu.ts");
  assert.ok(menu.includes("printDocument().catch("));
  assert.ok(!menu.includes("action: () => void printDocument()"));
});

console.log(`\nsweep140 store-ui: ${passed} checks passed`);
