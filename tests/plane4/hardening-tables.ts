/// <reference types="node" />
// Hardening pins for plane2/tables-surface (#139), stacked fix branch
// plane4/hardening-tables-sort. Run: node --import tsx tests/plane4/hardening-tables.ts
// FAIL on the #139 head (d81b9e65), PASS on the fix head.
// Defects: (1) a row sort remapped only a linked paste's anchor row, so a
// multi-row linked block tore — its rows scattered and a later refresh
// would overwrite unrelated rows with source rows. The sort now refuses
// (loudly, like row bands) while a multi-row link stands; a one-row link
// still follows its row. (2) renameSubcolumn accepted column 0 when the
// row-title header held a colon. (3) isIntegralEntry accepted hex/binary
// text ("0x10") into integer-only columns via Number().
import { ok, strictEqual } from "node:assert/strict";
import type { TableData } from "../../src/store/types";
import {
  isIntegralEntry,
  renameSubcolumn,
  rowOrderForSort,
  sortRowsByColumn,
} from "../../src/views/tables/table-data";

let passed = 0;
const pin = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const linkedMulti: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    ["r0", "30", "x"],
    ["r1", "10", "y"],
    ["r2", "20", "z"],
    ["r3", "40", "w"],
  ],
  linkedPaste: { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 0, col: 1, rows: 2, cols: 1, autoUpdate: true },
};

pin("sort refuses while a multi-row linked paste stands (no torn block)", () => {
  strictEqual(rowOrderForSort(linkedMulti, 1, "asc"), null);
  strictEqual(rowOrderForSort(linkedMulti, 1, "desc"), null);
  strictEqual(sortRowsByColumn(linkedMulti, 1, "asc"), linkedMulti);
});

pin("one-row linked paste still follows its row (unchanged)", () => {
  const one: TableData = { ...linkedMulti, linkedPaste: { ...linkedMulti.linkedPaste!, rows: 1 } };
  strictEqual(sortRowsByColumn(one, 1, "asc").linkedPaste?.row, 2);
});

pin("renameSubcolumn never renames the row-title column", () => {
  const d: TableData = { columns: ["Time:hrs", "A:Y1"], rows: [["1", "2"]] };
  strictEqual(renameSubcolumn(d, 0, "X"), d);
});

pin("integer entry refuses hex/binary text, keeps decimal wholes", () => {
  strictEqual(isIntegralEntry("0x10"), false);
  strictEqual(isIntegralEntry("0b11"), false);
  strictEqual(isIntegralEntry("1e3"), true);
  strictEqual(isIntegralEntry("1.0"), true);
  strictEqual(isIntegralEntry("3.5"), false);
  ok(isIntegralEntry("+3"));
});

console.log(`\nhardening-tables: ${passed} pins passed`);
