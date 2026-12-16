/// <reference types="node" />
// Plane 6 lane G hardening pins (stacked fixes on PR #156 and PR #170).
// Run: node --import tsx tests/plane6/hardening-r4r5.ts
// Defect 1 (#181): renameGroup / renameSubgroup renamed the columns and
// carried widths/decimals over, but left `integerColumns` keyed by the
// OLD full names — renaming a group/subgroup silently disarmed the
// integer-only guard (seq 337 / #139) for every renamed column.
// Defect 3 (#183): structural edits strictly inside a multi-row
// linked paste kept the stale span; the link now drops (values stay).
// Defect 2 (#182): applyYTitlePlacement clamped the title centre ALONG
// its axis inside the sheet, but not ACROSS it; a near-horizontal long
// Y title on a narrow graph centred off-sheet and the margin reserve
// grew past the figure width, leaving a negative-width plot area.
import { ok, strictEqual } from "node:assert/strict";
import type { GraphOptions, TableData } from "../../src/store/types";
import {
  deleteColumns,
  deleteRows,
  dropColumns,
  insertColumns,
  insertRows,
  permuteColumns,
  renameGroup,
  renameSubgroup,
} from "../../src/views/tables/table-data";
import { applyAxisFrame } from "../../src/views/graphs/axis-frame";
import { newGraphOptions } from "../../src/views/graphs/index";
import type { GraphFigure } from "../../src/views/graphs/index";

let passed = 0;
const pin = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const grouped: TableData = {
  columns: ["Title", "A:Y1", "A:Y2", "B:Y1"],
  rows: [["r", "1", "2", "3"]],
  widths: { "A:Y1": 50 },
  decimals: { "A:Y1": 2 },
  integerColumns: { "A:Y1": true, "B:Y1": true },
} as TableData;

pin("renameGroup carries the integer declaration to the new group name", () => {
  const out = renameGroup(grouped, "A", "Alpha");
  strictEqual(out.columns.join(","), "Title,Alpha:Y1,Alpha:Y2,B:Y1");
  strictEqual(out.integerColumns?.["Alpha:Y1"], true, "Alpha:Y1 keeps its integer declaration");
  strictEqual(out.integerColumns?.["A:Y1"], undefined, "old key is gone");
  strictEqual(out.integerColumns?.["B:Y1"], true, "other group untouched");
  strictEqual(out.widths?.["Alpha:Y1"], 50);
  strictEqual(out.decimals?.["Alpha:Y1"], 2);
});

pin("renameGroup with no declarations stays declaration-free", () => {
  const bare: TableData = { columns: ["Title", "A:Y1"], rows: [["r", "1"]] } as TableData;
  const out = renameGroup(bare, "A", "Alpha");
  strictEqual(out.integerColumns, undefined);
});

const nested = {
  columns: ["Title", "A:S1:R1", "A:S1:R2", "A:S2:R1", "B:S1:R1"],
  rows: [["r", "1", "2", "3", "4"]],
  widths: { "A:S1:R1": 40 },
  decimals: { "A:S1:R1": 1 },
  integerColumns: { "A:S1:R1": true, "A:S2:R1": true, "B:S1:R1": true },
} as unknown as TableData;

pin("renameSubgroup carries the integer declaration to the new subgroup name", () => {
  const out = renameSubgroup(nested, "A", "S1", "Mouse1");
  strictEqual(out.columns.join(","), "Title,A:Mouse1:R1,A:Mouse1:R2,A:S2:R1,B:S1:R1");
  strictEqual(out.integerColumns?.["A:Mouse1:R1"], true, "renamed subgroup column keeps its declaration");
  strictEqual(out.integerColumns?.["A:S1:R1"], undefined, "old key is gone");
  strictEqual(out.integerColumns?.["A:S2:R1"], true, "sibling subgroup untouched");
  strictEqual(out.integerColumns?.["B:S1:R1"], true, "other group untouched");
});

console.log(`\nhardening-r4r5 (tables-rename): ${passed} pins passed`);
function placed(width: number, height: number, title: string, rotation: number, horizontal = false) {
  const options = {
    ...newGraphOptions("xy-scatter"),
    width,
    height,
    ...(horizontal ? {} : { yTitleLocation: 0.5 }),
    yTitleLocation: 0.5,
    yTitleRotation: rotation,
  } as GraphOptions;
  const fig: GraphFigure = {
    data: [],
    layout: {
      xaxis: { title: { text: title, font: { size: 14 } } },
      yaxis: { title: { text: title, font: { size: 14 } } },
      margin: { l: 60, r: 16, t: 16, b: 16 },
      font: { size: 14 },
    },
  } as unknown as GraphFigure;
  applyAxisFrame(fig, options, { horizontal });
  const anns = (fig.layout.annotations as { x?: number; y?: number }[]) ?? [];
  return { a: anns[anns.length - 1], margin: fig.layout.margin as { l?: number; b?: number } };
}

pin("long horizontal-turned Y title on a narrow graph stays centred inside the sheet", () => {
  const { a, margin } = placed(200, 120, "x".repeat(60), 0);
  // Paper coords span the plot area (sweep 129 M11): convert back to
  // figure px — the oversized title centres across the sheet.
  const plotW = 200 - (margin.l ?? 0) - 16;
  const centrePx = (margin.l ?? 0) + (a?.x ?? 0) * plotW;
  ok(Math.abs(centrePx - 100) < 1e-9, `centre at sheet middle, got ${centrePx}px`);
});

pin("margin reserve never exceeds the figure (plot area stays positive)", () => {
  const { margin } = placed(200, 120, "x".repeat(60), 0);
  ok((margin.l ?? 0) < 200, `left margin ${margin.l} < width 200`);
  const h = placed(640, 120, "x".repeat(60), 0, true);
  ok((h.margin.b ?? 0) < 120, `bottom margin ${h.margin.b} < height 120`);
});

pin("ordinary relocated title keeps its inside-edge placement (unchanged)", () => {
  // Default graph 640px, modest title, rotation -90 via location move:
  // centre sits just inside the left edge, thickness halfW small.
  const { a, margin } = placed(640, 480, "Short title", 0.25);
  const plotW = 640 - (margin.l ?? 0) - 16;
  const centrePx = (margin.l ?? 0) + (a?.x ?? 0) * plotW;
  ok(centrePx >= 0 && centrePx < (margin.l ?? 0), `centre inside the reserved strip, got ${centrePx}px`);
  ok((margin.l ?? 0) >= 44, "title strip still reserved");
});

console.log(`\nhardening-r4r5 (ytitle): ${passed} pins passed`);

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
