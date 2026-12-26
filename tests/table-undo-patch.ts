/// <reference types="node" />
// Q6-4b regression tests: structural-sharing 100k-row table undo/redo patch engine.
// Run: node --import tsx tests/table-undo-patch.ts
import { performance } from "node:perf_hooks";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { buildColumnarTable, columnarCellText, columnarToTableData } from "../src/lib/columnar-table";
import {
  applyCellEditsImmutable,
  applyTableEditPatch,
  invertTableEditPatch,
} from "../src/lib/table-undo-patch";
import type { TableData } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("structural sharing preserves untouched row references", () => {
  const base: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      ["1", "10", "20"],
      ["2", "30", "40"],
      ["3", "50", "60"],
    ],
  };
  const { data: next, patch } = applyCellEditsImmutable(base, [{ row: 1, col: 2, value: "99" }]);
  strictEqual(next.rows[0], base.rows[0], "untouched row 0 must share reference");
  strictEqual(next.rows[2], base.rows[2], "untouched row 2 must share reference");
  ok(next.rows[1] !== base.rows[1], "touched row 1 must be cloned");
  strictEqual(base.rows[1]![2], "40", "original data must not mutate");
  strictEqual(next.rows[1]![2], "99");
  strictEqual(patch.edits.length, 1);
});

check("duplicate-cell patch inversion restores exact original value", () => {
  const base: TableData = {
    columns: ["Title", "X"],
    rows: [["1", "initial"]],
  };
  const { data: after, patch } = applyCellEditsImmutable(base, [
    { row: 0, col: 1, value: "mid" },
    { row: 0, col: 1, value: "final" },
  ]);
  strictEqual(after.rows[0]![1], "final");

  const undoPatch = invertTableEditPatch(patch);
  const { data: undone } = applyTableEditPatch(after, undoPatch);
  strictEqual(undone.rows[0]![1], "initial");

  const { data: redone } = applyTableEditPatch(undone, patch);
  strictEqual(redone.rows[0]![1], "final");
});

check("100k x 10 single cell edit + undo + redo completes in <50ms with synced ColumnarTableCache", () => {
  const cols = Array.from({ length: 10 }, (_, i) => `C${i}`);
  const rows: (string | null)[][] = Array.from({ length: 100_000 }, (_, r) =>
    Array.from({ length: 10 }, (_, c) => (c === 0 ? `R${r}` : String(r + c * 0.5))),
  );
  const table: TableData = { columns: cols, rows };
  const cache = buildColumnarTable(table);

  const t0 = performance.now();
  const edited = applyCellEditsImmutable(table, [{ row: 54_321, col: 3, value: "777.25" }], cache);
  const dt = performance.now() - t0;
  ok(dt < 50, `single 100k-row edit took ${dt.toFixed(2)} ms (limit 50 ms)`);
  strictEqual(edited.data.rows[0], table.rows[0]);
  strictEqual(edited.data.rows[54_321]![3], "777.25");
  strictEqual(columnarCellText(edited.cache!, 54_321, 3), "777.25");

  const undone = applyTableEditPatch(edited.data, invertTableEditPatch(edited.patch), edited.cache);
  strictEqual(undone.data.rows[54_321]![3], table.rows[54_321]![3]);
  strictEqual(columnarCellText(undone.cache!, 54_321, 3), table.rows[54_321]![3]);
  console.log(`     (100k×10 structural edit: ${dt.toFixed(2)} ms)`);
});

check("ragged short-row edit round-trips and undo restores the exact row (sweep 176 D5)", () => {
  const base: TableData = { columns: ["Title", "A", "B"], rows: [["only"], ["x", "1", "2"]] };
  const cache = buildColumnarTable(base);
  const edited = applyCellEditsImmutable(base, [{ row: 0, col: 2, value: "99" }], cache);
  strictEqual(edited.data.rows[0]!.length, 3);
  strictEqual(edited.data.rows[0]![2], "99");
  deepStrictEqual(columnarToTableData(edited.cache!).rows[0], ["only", null, "99"]);
  const undone = applyTableEditPatch(edited.data, invertTableEditPatch(edited.patch), edited.cache);
  deepStrictEqual(undone.data.rows[0], ["only"], "undo restores the exact ragged row, no explicit nulls");
  deepStrictEqual(columnarToTableData(undone.cache!).rows[0], ["only"]);
  const redone = applyTableEditPatch(undone.data, edited.patch, undone.cache);
  strictEqual(redone.data.rows[0]![2], "99");
  deepStrictEqual(columnarToTableData(redone.cache!).rows[0], ["only", null, "99"]);
});

console.log(`\n${passed}/${passed} checks passed.`);
