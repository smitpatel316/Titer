/// <reference types="node" />
// Plane 6 lane G hardening pins (audit branch on origin/main bc400c17).
// Run: node --import tsx tests/plane6/hardening-r4r5.ts
// FAIL on bc400c17, PASS on this head.
// Defect: #156 refuses a row SORT over a multi-row linked paste because
// only the anchor follows and the block tears. The same tear existed on
// main for structural edits strictly INSIDE the block: insert/delete
// rows or columns inside the span, column permutations that scatter or
// reorder the block, and dropping a non-anchor block column all kept
// the stale span — a later refresh would write source rows/columns over
// unrelated cells. The link now goes (values stay), exactly as it
// already did when the anchor itself was deleted; edits at/above the
// anchor or wholly outside the block keep the shifted link.
import { strictEqual } from "node:assert/strict";
import type { TableData } from "../../src/store/types";
import {
  deleteColumns,
  deleteRows,
  dropColumns,
  insertColumns,
  insertRows,
  permuteColumns,
} from "../../src/views/tables/table-data";

let passed = 0;
const pin = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const base: TableData = {
  columns: ["Title", "A", "B", "C", "D"],
  rows: [
    ["r0", "a0", "b0", "c0", "d0"],
    ["r1", "a1", "b1", "c1", "d1"],
    ["r2", "a2", "b2", "c2", "d2"],
    ["r3", "a3", "b3", "c3", "d3"],
    ["r4", "a4", "b4", "c4", "d4"],
  ],
  linkedPaste: { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 1, col: 1, rows: 3, cols: 2, autoUpdate: true },
} as TableData;
// Block: rows 1..3, cols 1..2 (A,B).

pin("insert inside the block drops the link; at/above anchor shifts it; below leaves it", () => {
  strictEqual(insertRows(base, 2, 1).linkedPaste, undefined, "row insert inside block tears -> link goes");
  strictEqual(insertColumns(base, 2, 1, "column").linkedPaste, undefined, "col insert inside block tears -> link goes");
  strictEqual(insertRows(base, 1, 1).linkedPaste?.row, 2, "insert at anchor shifts block whole");
  strictEqual(insertRows(base, 4, 1).linkedPaste?.row, 1, "insert just below block leaves it");
  strictEqual(insertRows(base, 0, 1).linkedPaste?.row, 2, "insert above block shifts it");
});

pin("delete inside the block drops the link; anchor delete already did; outside shifts", () => {
  strictEqual(deleteRows(base, 2, 1).linkedPaste, undefined, "row delete inside block tears -> link goes");
  strictEqual(deleteRows(base, 3, 1).linkedPaste, undefined, "last block row delete tears -> link goes");
  strictEqual(deleteColumns(base, 2, 1).linkedPaste, undefined, "col delete inside block tears -> link goes");
  strictEqual(deleteRows(base, 1, 1).linkedPaste, undefined, "anchor delete drops (pre-existing)");
  strictEqual(deleteRows(base, 0, 1).linkedPaste?.row, 0, "delete above block pulls it up");
  strictEqual(deleteRows(base, 4, 1).linkedPaste?.row, 1, "delete below block leaves it");
});

pin("column permutation keeps the link only when the block stays together in order", () => {
  strictEqual(permuteColumns(base, [0, 3, 4, 1, 2]).linkedPaste?.col, 3, "block moved whole: link follows");
  strictEqual(permuteColumns(base, [0, 3, 2, 1, 4]).linkedPaste, undefined, "block scattered: link goes");
  strictEqual(permuteColumns(base, [0, 2, 1, 3, 4]).linkedPaste, undefined, "block reordered: link goes");
});

pin("dropping a non-anchor block column drops the link; dropping outside keeps it", () => {
  strictEqual(dropColumns(base, [2]).linkedPaste, undefined, "second block column dropped -> link goes");
  strictEqual(dropColumns(base, [4]).linkedPaste?.col, 1, "column past the block dropped: link stays");
  strictEqual(dropColumns(base, [1]).linkedPaste, undefined, "anchor column dropped: link goes (pre-existing)");
});

console.log(`\nhardening-r4r5 (main audit): ${passed} pins passed`);
