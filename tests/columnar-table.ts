/// <reference types="node" />
// Q6-4 regression & perf tests: columnar Float64Array table cache.
// Run: node --import tsx tests/columnar-table.ts
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import {
  buildColumnarTable,
  columnarCellText,
  columnarSummary,
  columnarToTableData,
  editColumnarCell,
} from "../src/lib/columnar-table";
import type { TableData } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("lossless round-trip preserves numbers, formatting, text, and blanks", () => {
  const data: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      ["Row 1", "1.00", "2.5"],
      ["Row 2", "NA", null],
      ["Row 3", "42", ""],
    ],
  };
  const cache = buildColumnarTable(data);
  const round = columnarToTableData(cache);
  deepStrictEqual(round.columns, data.columns);
  strictEqual(round.rows[0]![0], "Row 1");
  strictEqual(round.rows[0]![1], "1.00");
  strictEqual(round.rows[0]![2], "2.5");
  strictEqual(round.rows[1]![1], "NA");
  strictEqual(round.rows[1]![2], null);
  strictEqual(round.rows[2]![1], "42");
  strictEqual(round.rows[2]![2], "", "empty string is a value distinct from null (sweep 175 D8)");
});

check("editColumnarCell uses structural sharing (untouched columns keep === identity)", () => {
  const data: TableData = {
    columns: ["Title", "X", "Y"],
    rows: [
      ["1", "10", "100"],
      ["2", "20", "200"],
    ],
  };
  const prev = buildColumnarTable(data);
  const next = editColumnarCell(prev, 1, 1, "99.5");
  strictEqual(next.version, prev.version + 1);
  strictEqual(next.columns[0], prev.columns[0]);
  strictEqual(next.columns[2], prev.columns[2]);
  ok(next.columns[1] !== prev.columns[1]);
  strictEqual(columnarCellText(prev, 1, 1), "20");
  strictEqual(columnarCellText(next, 1, 1), "99.5");
  throws(() => editColumnarCell(prev, 99, 0, "1"), RangeError);
  throws(() => editColumnarCell(prev, 0, 99, "1"), RangeError);
});

check("columnarSummary Welford stats match exact values", () => {
  const data: TableData = {
    columns: ["Title", "V"],
    rows: [["1", "2"], ["2", "4"], ["3", "4"], ["4", "4"], ["5", "5"], ["6", "5"], ["7", "7"], ["8", "9"], ["9", null]],
  };
  const cache = buildColumnarTable(data);
  const s = columnarSummary(cache, 1);
  strictEqual(s.n, 8);
  strictEqual(s.min, 2);
  strictEqual(s.max, 9);
  strictEqual(s.mean, 5);
  ok(Math.abs((s.sd ?? 0) - Math.sqrt(32 / 7)) < 1e-12);
});

check("100k-row x 10-col build < 800 ms and single-cell edit < 16 ms", () => {
  const rowsCount = 100_000;
  const colsCount = 10;
  const columns = Array.from({ length: colsCount }, (_, c) => `C${c}`);
  const rows: (string | null)[][] = new Array(rowsCount);
  for (let r = 0; r < rowsCount; r++) {
    const row: (string | null)[] = new Array(colsCount);
    for (let c = 0; c < colsCount; c++) row[c] = String(r + c * 0.5);
    rows[r] = row;
  }
  const t0 = performance.now();
  const cache = buildColumnarTable({ columns, rows });
  const buildMs = performance.now() - t0;

  const t1 = performance.now();
  const edited = editColumnarCell(cache, 50_000, 3, "12345.678");
  const editMs = performance.now() - t1;

  ok(buildMs < 800, `build took ${buildMs.toFixed(1)} ms (limit 800 ms)`);
  ok(editMs < 16, `edit took ${editMs.toFixed(2)} ms (limit 16 ms)`);
  strictEqual(edited.columns[0], cache.columns[0]);
  strictEqual(columnarCellText(edited, 50_000, 3), "12345.678");
  console.log(`     (100k x 10 build: ${buildMs.toFixed(1)} ms, edit: ${editMs.toFixed(2)} ms)`);
});

check("editing a ragged short row extends it and round-trips (sweep 176 D5)", () => {
  const data: TableData = { columns: ["Title", "A", "B"], rows: [["only"], ["x", "1", "2"]] };
  const cache = buildColumnarTable(data);
  const edited = editColumnarCell(cache, 0, 2, "99");
  const round = columnarToTableData(edited);
  deepStrictEqual(round.rows[0], ["only", null, "99"], "edited cell past the ragged end must survive the round-trip");
  deepStrictEqual(columnarToTableData(cache).rows[0], ["only"], "original cache keeps the ragged length");
});

console.log(`\n${passed}/${passed} checks passed.`);
