/// <reference types="node" />
// Seq 968 + 969 (Helix 1.1.8 clean-room, Plane spec only).
//   968: undoing back to the saved state clears the unsaved mark;
//        redo / edit-after-undo re-dirty.
//   969: numbers grouped with spaces or apostrophes, or written with
//        a typographic minus (U+2212), get the same detection +
//        one-click convert offer as decimal-comma / comma-grouped
//        cells, with date/text false positives guarded out.
// Standalone: `node --import tsx tests/helix118/seq968-969.ts`.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { TableData } from "../../src/store/types";
import { parseCell } from "../../src/lib/numeric";
import * as DF from "../../src/lib/decimal-format";
import * as TD from "../../src/views/tables/table-data";
import { makeInitialState, reducer, type ProjectState } from "../../src/store/use-project-store";

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ── Seq 969: alternate spellings convert, then parse ────────────────────

check("969: space grouping converts (plain, fraction, comma fraction, signed)", () => {
  const cases: [string, string][] = [
    ["1 234", "1234"],
    ["1 234 567", "1234567"],
    ["12 345 678.25", "12345678.25"],
    ["1 234,5", "1234.5"],
    ["-1 234", "-1234"],
    ["+1 234", "+1234"],
    ["1\u00A0234\u00A0567", "1234567"], // no-break spaces
    ["1\u202F234", "1234"], // narrow no-break space
    ["1\u2009234", "1234"], // thin space
    ["9 876e2", "9876e2"],
  ];
  for (const [input, expected] of cases) {
    strictEqual(DF.thousandsToPlain(input), expected, JSON.stringify(input));
    ok(parseCell(expected) !== null, `${expected} parses`);
  }
});

check("969: apostrophe grouping converts (ASCII and typographic)", () => {
  const cases: [string, string][] = [
    ["1'234", "1234"],
    ["1'234'567.89", "1234567.89"],
    ["1\u2019234", "1234"],
    ["-12'345", "-12345"],
    ["1'234,5", "1234.5"],
  ];
  for (const [input, expected] of cases) strictEqual(DF.thousandsToPlain(input), expected, JSON.stringify(input));
});

check("969: typographic minus converts (plain, grouped, comma fraction)", () => {
  const cases: [string, string][] = [
    ["\u22125", "-5"],
    ["\u22125.5", "-5.5"],
    ["\u2212.5", "-.5"],
    ["\u22121,5", "-1.5"],
    ["\u22121234,5", "-1234.5"],
    ["\u22124,096e+007", "-4.096e+007"],
    ["\u22121 234 567", "-1234567"],
    ["\u22121'234.5", "-1234.5"],
    ["\u22121,234,567", "-1234567"], // comma thousands, typo sign
    ["\u22121,234.5", "-1234.5"],
    ["\u22121,234", "-1234"], // bare group: thousands reading, like ASCII
    ["1 234e\u22123", "1234e-3"],
  ];
  for (const [input, expected] of cases) {
    strictEqual(DF.thousandsToPlain(input), expected, JSON.stringify(input));
    ok(parseCell(expected) !== null, `${expected} parses`);
  }
  strictEqual(parseCell(DF.thousandsToPlain("\u22121 234,5")!), -1234.5);
});

check("969: dates, text and malformed groupings are left alone", () => {
  const negatives = [
    "2024 01 15", // ISO date
    "15 01 2024", // European date
    "2024-01-15",
    "555 123 4567", // phone
    "555 1234",
    "12 34", // two numbers, not a grouping
    "1 23 456", // Indian grouping: not the offered shape
    "1 234 56",
    "1234 567", // head group too long
    "0 123", // leading-zero head
    "01 234",
    "0'123",
    "1 234 abc",
    "hello world",
    "1 234-5", // range
    "1'234'56",
    "1''234",
    "'1234",
    "1234'",
    "1 234'567", // mixed separator kinds
    "\u2212", // minus alone
    "\u2212abc",
    "\u22125-3",
    "1 234.", // dangling fraction point
    "1 234,",
    "1  234", // double space
    "",
    "1234", // already plain
    "1.5",
  ];
  for (const input of negatives) strictEqual(DF.thousandsToPlain(input), null, JSON.stringify(input));
});

check("969: readings stay disjoint from decimal-comma detection", () => {
  const corpus = [
    "1,234",
    "1,5",
    "1 234,5",
    "\u22121,5",
    "\u22121,234",
    "1'234",
    "1.234,5",
    "4,096e+007",
    // Sweep 170: typographic-minus forms the decimal-comma reading
    // cannot claim as typed, so the alternate-spelling offer owns them.
    "\u22121.234,5",
    "1.5e\u22123",
    "1,234e\u22123",
    "1,5e\u22123",
    "1,234,567e\u22123",
    "1,234.5e\u22123",
  ];
  for (const value of corpus) {
    const both = DF.thousandsToPlain(value) !== null && DF.decimalCommaToPoint(value) !== null;
    ok(!both, `${JSON.stringify(value)}: both readings claimed it`);
  }
});

check("969: comma mode offers alternate spellings, never comma grouping", () => {
  strictEqual(DF.thousandsToPlain("1 234,5", ","), "1234.5");
  strictEqual(DF.thousandsToPlain("1'234", ","), "1234");
  strictEqual(DF.thousandsToPlain("\u22125,5", ","), "-5.5");
  strictEqual(DF.thousandsToPlain("10,000", ","), null, "comma grouping is the decimal point's territory");
  strictEqual(DF.thousandsToPlain("\u22121,234,567", ","), null);
  strictEqual(DF.thousandsToPlain("10,000", "."), "10000", "point mode unchanged (seq 951)");
});

check("sweep170: comma mode converts a bare typographic-minus decimal comma", () => {
  // The ambiguous thousands shape is only ambiguous in point mode: in
  // comma mode the comma is the decimal point and the thousands
  // reading is off, so excluding it left "−1,234" text with no offer.
  strictEqual(DF.thousandsToPlain("\u22121,234", ","), "-1.234");
  strictEqual(DF.thousandsToPlain("\u22121,234", "."), "-1234", "point mode keeps the thousands reading");
  strictEqual(DF.thousandsToPlain("\u221212,345", ","), "-12.345");
  strictEqual(DF.thousandsToPlain("\u221212,345", "."), "-12345");
  strictEqual(DF.thousandsToPlain("\u22121,234,567", ","), null, "grouped thousands stay off in comma mode");
});

check("sweep170: typographic minus normalizes in European and exponent forms", () => {
  const cases: [string, string][] = [
    ["\u22121.234,5", "-1234.5"], // European thousands dots, like its ASCII twin
    ["\u22121.234.567,89", "-1234567.89"],
    ["\u22121.234,5e\u22123", "-1234.5e-3"],
    ["1.5e\u22123", "1.5e-3"], // typo minus in the exponent, plain form
    ["-1.5e\u22123", "-1.5e-3"],
    ["5e\u22123", "5e-3"],
    [".5e\u22123", ".5e-3"],
    ["1,234e\u22123", "1.234e-3"], // comma form: exponent disambiguates
    ["1,5e\u22123", "1.5e-3"],
    ["1,234,567e\u22123", "1234567e-3"], // grouped thousands, typo exponent
    ["1,234.5e\u22123", "1234.5e-3"],
  ];
  for (const [input, expected] of cases) {
    strictEqual(DF.thousandsToPlain(input), expected, JSON.stringify(input));
    ok(parseCell(expected) !== null, `${expected} parses`);
  }
  strictEqual(DF.thousandsToPlain("\u22121.234,5", ","), "-1234.5", "comma mode offers it too");
  strictEqual(DF.thousandsToPlain("1,234e\u22123", ","), "1.234e-3");
  strictEqual(DF.thousandsToPlain("1,234,567e\u22123", ","), null, "comma grouping stays off");
  for (const input of ["1.5e\u2212", "e\u22123", "\u22121.234,5,6", "1,234e\u22123,5"])
    strictEqual(DF.thousandsToPlain(input), null, JSON.stringify(input));
});

const altTable: TableData = {
  columns: ["Title", "A", "B", "Calc"],
  calculated: [{ name: "Calc", formula: "A + B" }],
  rows: [
    ["1 234", "1 234 567", "1'234.5", "2 500"],
    ["r2", "\u22125.5", "2024 01 15", null],
  ],
};

check("969: detection finds data cells, skips row titles/calculated/dates", () => {
  deepStrictEqual(DF.thousandsGroupedCells(altTable), [
    { r: 0, c: 1, value: "1 234 567", converted: "1234567" },
    { r: 0, c: 2, value: "1'234.5", converted: "1234.5" },
    { r: 1, c: 1, value: "\u22125.5", converted: "-5.5" },
  ]);
  strictEqual(DF.hasThousandsGroupedCells(altTable), true);
  // Separator caches don't leak into each other.
  strictEqual(DF.hasThousandsGroupedCells(altTable, ","), true);
  const commaOnly: TableData = { columns: ["Title", "A"], rows: [["r1", "10,000"]] };
  strictEqual(DF.hasThousandsGroupedCells(commaOnly, "."), true);
  strictEqual(DF.hasThousandsGroupedCells(commaOnly, ","), false);
  strictEqual(DF.hasThousandsGroupedCells(commaOnly, "."), true, "point cache intact after comma ask");
});

check("969: one-click convert rewrites exactly the detected cells; values then analyse", () => {
  const converted = TD.convertThousandsGrouped(altTable);
  deepStrictEqual(converted.rows, [
    ["1 234", "1234567", "1234.5", "2 500"],
    ["r2", "-5.5", "2024 01 15", null],
  ]);
  strictEqual(altTable.rows[0]?.[1], "1 234 567", "input untouched");
  deepStrictEqual(DF.thousandsGroupedCells(converted), [], "nothing left after converting");
  strictEqual(parseCell(converted.rows[0][1]), 1234567);
  strictEqual(parseCell(converted.rows[1][1]), -5.5);
  // Comma-mode convert leaves comma grouping alone.
  const mixed: TableData = { columns: ["Title", "A", "B"], rows: [["r1", "10,000", "1 234"]] };
  deepStrictEqual(TD.convertThousandsGrouped(mixed, ",").rows, [["r1", "10,000", "1234"]]);
  deepStrictEqual(TD.convertThousandsGrouped(mixed, ".").rows, [["r1", "10000", "1234"]]);
});

check("969 wiring: grid banner + menu offer the convert in either mode (source pin)", () => {
  const root = new URL("../../", import.meta.url);
  const grid = readFileSync(new URL("src/views/tables/grid.tsx", root), "utf8");
  ok(grid.includes("thousandsGroupedCells(data, separator)"), "grid detection is not separator-aware");
  ok(grid.includes("convertThousandsGrouped(data, separator)"), "grid convert is not separator-aware");
  const menu = readFileSync(new URL("src/views/tables/grid-menu.ts", root), "utf8");
  ok(menu.includes("hasThousandsGrouped(data, separator)"), "menu detection is not separator-aware");
});

// ── Seq 968: undo to the saved state clears the unsaved mark ────────────

const rename = (s: ProjectState, name: string): ProjectState =>
  reducer(s, { type: "rename", id: s.rootOrder[0], name });
const undo = (s: ProjectState): ProjectState => reducer(s, { type: "undo" });
const redo = (s: ProjectState): ProjectState => reducer(s, { type: "redo" });
const save = (s: ProjectState): ProjectState =>
  reducer(s, { type: "markSaved", filePath: "/tmp/seq968.hlx", savedRevision: s.revision });

check("968: save -> edit -> undo = clean, redo = dirty, undo again = clean", () => {
  let s = save(makeInitialState());
  strictEqual(s.isDirty, false, "saved is clean");
  s = rename(s, "Renamed");
  strictEqual(s.isDirty, true, "edit dirties");
  s = undo(s);
  strictEqual(s.isDirty, false, "undo to saved clears the mark");
  s = redo(s);
  strictEqual(s.isDirty, true, "redo away from saved re-dirties");
  s = undo(s);
  strictEqual(s.isDirty, false, "undo back to saved is clean again");
});

check("968: edit-after-undo = dirty, and its undo returns to clean", () => {
  let s = save(makeInitialState());
  s = undo(rename(s, "First"));
  strictEqual(s.isDirty, false);
  s = rename(s, "Second");
  strictEqual(s.isDirty, true, "diverging edit dirties");
  strictEqual(undo(s).isDirty, false, "undoing the diverging edit lands on saved");
});

check("968: several edits undo one by one; only the saved landing is clean", () => {
  let s = save(makeInitialState());
  s = rename(rename(s, "One"), "Two");
  s = undo(s);
  strictEqual(s.isDirty, true, "mid-history is still dirty");
  s = undo(s);
  strictEqual(s.isDirty, false, "fully undone is clean");
  strictEqual(undo(s), s, "undo with empty history is a no-op");
});

check("968: save mid-history — undo past the save is dirty, redo to it is clean", () => {
  let s = rename(makeInitialState(), "Before save");
  s = save(s);
  s = rename(s, "After save");
  s = undo(s);
  strictEqual(s.isDirty, false, "undo to the mid-history save is clean");
  s = undo(s);
  strictEqual(s.isDirty, true, "undo past the save diverges from the file");
  s = redo(s);
  strictEqual(s.isDirty, false, "redo forward to the save is clean");
  s = redo(s);
  strictEqual(s.isDirty, true, "redo past the save re-dirties");
});

check("968: fresh project — edit then undo back to the start is clean", () => {
  const s0 = makeInitialState();
  strictEqual(s0.isDirty, false);
  strictEqual(undo(rename(s0, "X")).isDirty, false);
});

check("968: clean load is the saved state; edited load has none", () => {
  const base = makeInitialState();
  const loaded = reducer(base, {
    type: "load",
    nodes: base.nodes,
    rootOrder: base.rootOrder,
    childOrder: base.childOrder,
    activeNodeId: base.activeNodeId,
    filePath: "/tmp/seq968.hlx",
  });
  strictEqual(loaded.isDirty, false);
  strictEqual(undo(rename(loaded, "X")).isDirty, false, "undo to the loaded content is clean");
  const edited = reducer(base, {
    type: "load",
    nodes: base.nodes,
    rootOrder: base.rootOrder,
    childOrder: base.childOrder,
    activeNodeId: base.activeNodeId,
    filePath: "/tmp/seq968.hlx",
    edited: true,
  });
  strictEqual(edited.isDirty, true, "edited load starts dirty");
  strictEqual(undo(rename(edited, "X")).isDirty, true, "no saved state at hand: undo stays dirty");
});

check("968: an edit racing the save keeps undo conservative until next save", () => {
  let s = makeInitialState();
  const savedRevision = s.revision;
  s = rename(s, "Mid-save edit");
  s = reducer(s, { type: "markSaved", filePath: "/tmp/seq968.hlx", savedRevision });
  strictEqual(s.isDirty, true, "mid-save edit stays unsaved (existing guard)");
  strictEqual(undo(s).isDirty, true, "written content not at hand: undo stays dirty");
  const resaved = save(undo(s));
  strictEqual(resaved.isDirty, false);
  strictEqual(undo(rename(resaved, "Y")).isDirty, false, "next save re-arms the identity");
});

check("968: retyping the saved values by hand stays dirty (identity, not equality)", () => {
  let s = save(makeInitialState());
  const original = s.nodes[s.rootOrder[0]].name;
  s = rename(rename(s, "Other"), original);
  strictEqual(s.isDirty, true, "same name, new content: still unsaved");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
