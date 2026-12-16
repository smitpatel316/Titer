/// <reference types="node" />
// Lane E hardening pins (Round 4): regression pins for the main-branch
// invariants the Round 2-3 PR surfaces (#139-#155) build on, probed
// adversarially while auditing those PRs. These PASS on the base
// (bc400c17) and on this head by design — they pin behaviour that must
// not drift when the stacked PRs land. The two confirmed PR-branch
// defects have their own FAIL-on-PR-head pins in the stacked fix PRs
// (tests/plane4/hardening-tables.ts on plane4/hardening-tables-sort,
// tests/plane4/hardening-inset.ts on plane4/hardening-inset-dense).
// Run: node --import tsx tests/plane4/hardening.ts
import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { levelKey } from "../../src/lib/variable-types";
import { atRiskTicks } from "../../src/views/graphs/survival";
import { linkedPasteAfterDelete, linkedPasteAfterInsert } from "../../src/views/tables/table-data";
import { trimUndoPast } from "../../src/store/use-project-store";
import type { LinkedPaste, TableData } from "../../src/store/types";

let passed = 0;
const pin = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const link: LinkedPaste = { sourcePath: "/tmp/x.csv", sourceName: "x.csv", kind: "csv", row: 5, col: 2, rows: 3, cols: 2, autoUpdate: true };

pin("linked paste: insert at/above the anchor shifts it, below leaves it", () => {
  strictEqual(linkedPasteAfterInsert(link, "row", 5, 2).row, 7);
  strictEqual(linkedPasteAfterInsert(link, "row", 6, 2).row, 5);
  strictEqual(linkedPasteAfterInsert(link, "col", 0, 1).col, 3);
});

pin("linked paste: deleting the anchor row drops the link (never refreshes misaligned)", () => {
  strictEqual(linkedPasteAfterDelete(link, "row", 5, 1), undefined);
  strictEqual(linkedPasteAfterDelete(link, "row", 3, 2)!.row, 3); // anchor past the cut pulls up
  strictEqual(linkedPasteAfterDelete(link, "row", 9, 2)!.row, 5); // below the cut: unchanged
  strictEqual(linkedPasteAfterDelete(link, "col", 2, 1), undefined);
});

const data = (nrows: number): TableData =>
  ({ columns: ["T", "A"], rows: Array.from({ length: nrows }, (_, i) => [`r${i}`, "1"]) }) as TableData;
const contentOf = (d: TableData) =>
  ({ nodes: { t: { id: "t", type: "table", name: "T", parentId: null, tableType: "column", data: d } }, rootOrder: ["t"], childOrder: {}, projectName: "P" }) as never;
const step = (label: string, d: TableData) => ({ label, content: contentOf(d) });

pin("trimUndoPast: a zero budget still keeps the newest step (undo never jumps the last edit)", () => {
  const past = [step("s1", data(10)), step("s2", data(10)), step("s3", data(10))];
  const trimmed = trimUndoPast(past as never, [], contentOf(data(1)), 0);
  deepStrictEqual(trimmed.map((s: { label: string }) => s.label), ["s3"]);
});

pin("trimUndoPast: within budget the stack is returned untouched", () => {
  const past = [step("s1", data(2)), step("s2", data(2))];
  strictEqual(trimUndoPast(past as never, [], contentOf(data(1)), 1_000_000), past);
});

pin("levelKey: case and edge-whitespace variants share one key; interior text differs", () => {
  strictEqual(levelKey("Male"), levelKey("male"));
  strictEqual(levelKey(" Male "), levelKey("male"));
  strictEqual(levelKey("a b"), levelKey("A B"));
  strictEqual(levelKey("a b") === levelKey("ab"), false);
});

pin("atRiskTicks: ticks are float-cleaned and there is always at least one", () => {
  const ticks = atRiskTicks(0, 1, 0.1);
  strictEqual(ticks.length, 11);
  strictEqual(ticks[3], 0.3);
  strictEqual(ticks[10], 1);
  deepStrictEqual(atRiskTicks(2, 5, Number.NaN), [2]);
});

console.log(`\nhardening: ${passed} pins passed`);
