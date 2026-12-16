/// <reference types="node" />
// Plane 6 lane G hardening pins (stacked fix on plane4/hardening-tables-sort, PR #156).
// Run: node --import tsx tests/plane6/hardening-r4r5.ts
// FAIL on the #156 head (cbba4874), PASS on this fix head.
// Defect: renameGroup / renameSubgroup renamed the columns and carried
// widths/decimals over, but left `integerColumns` keyed by the OLD full
// names — so renaming a group or subgroup silently disarmed the
// integer-only guard (seq 337 / #139) for every renamed column.
// renameColumn and renameSubcolumn already carried the declaration over.
import { strictEqual } from "node:assert/strict";
import type { TableData } from "../../src/store/types";
import { renameGroup, renameSubgroup } from "../../src/views/tables/table-data";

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
