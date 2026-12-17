/// <reference types="node" />
// Seq 944 (lane F, phase 1): the A1 table formula engine — dependency graph,
// cycle detection and recalculation adapted from Graphitix's MIT formula
// engine (see src/lib/formula-engine.ts for attribution), plus the TableData
// adapter the grid gesture and store funnel use. Standalone per-lane pins:
//
//   node --import tsx tests/plane26/seq944-formulas.ts
//
// Exits 1 on any failure. Fixtures here are re-derived for Titer's rules
// (exact doubles, header offset 1), not copied from Graphitix's suite.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  colToLabel,
  createFormulaModel,
  FormulaModel,
  labelToCol,
  parseA1,
  parseCellFormula,
  remapCellFormulas,
  resolveCellFormulas,
  setCellFormula,
  shiftFormulaReferences,
  toA1,
  isA1FormulaText,
  formulaProvenance,
  cellFormulaAt,
  readCellFormulas,
  extractReferences,
} from "../../src/lib/formula-engine";
import { addCalculatedVariable, recomputeCalculated } from "../../src/lib/calcvars";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { deleteColumns, insertRows, writeBlock } from "../../src/views/tables/table-data";
import type { ProjectNode, TableData } from "../../src/store/types";

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);

const table = (columns: string[], rows: (string | null)[][]): TableData => ({ columns, rows });
const cell = (data: TableData, r: number, c: number): string | null => data.rows[r]?.[c] ?? null;

check("seq944: A1 addressing — labels, parse (with $ absolutes) and offset formatting", () => {
  strictEqual(colToLabel(0), "A");
  strictEqual(colToLabel(25), "Z");
  strictEqual(colToLabel(26), "AA");
  strictEqual(labelToCol("A"), 0);
  strictEqual(labelToCol("AA"), 26);
  strictEqual(labelToCol(""), null);
  deepStrictEqual(parseA1("B2"), { row: 1, col: 1 });
  deepStrictEqual(parseA1("$B$2"), { row: 1, col: 1 });
  strictEqual(parseA1("B0"), null);
  strictEqual(parseA1("2B"), null);
  strictEqual(toA1(1, 1), "B2");
  strictEqual(toA1(1, 2, { a1RowOffset: 1 }), "C1");
  strictEqual(toA1(0, 0, { a1RowOffset: 1 }), null);
});

check("seq944: model resolves A1 refs under a header offset, and without one", () => {
  const offset = createFormulaModel({ headerRows: 1, a1RowOffset: 1 });
  offset.rebuildFromMatrix([
    ["Control", "Treatment", "Result"],
    ["1", "2", "=A1+B1"],
  ]);
  strictEqual(offset.getResolvedAt(1, 2), 3);
  const plain = new FormulaModel({ headerRows: 1 });
  plain.rebuildFromMatrix([
    ["10", "20", "Header"],
    ["1", "2", "=A1+B1"],
  ]);
  strictEqual(plain.getResolvedAt(1, 2), 30);
  const absolute = createFormulaModel({ headerRows: 1, a1RowOffset: 1 });
  absolute.rebuildFromMatrix([
    ["A", "B", "C"],
    ["5", "2", "=SUM($A1,B$1,$A$1)"],
  ]);
  strictEqual(absolute.getResolvedAt(1, 2), 12);
});

check("seq944: arithmetic keeps Titer's exact doubles (no float snap)", () => {
  const model = createFormulaModel({ headerRows: 1, a1RowOffset: 1 });
  model.rebuildFromMatrix([
    ["A", "B", "C", "D"],
    ["17.3", "16.6", "=A1+B1", "=0.1+0.2"],
  ]);
  strictEqual(model.getResolvedAt(1, 2), 17.3 + 16.6);
  strictEqual(String(model.getResolvedAt(1, 3)), String(0.1 + 0.2));
  strictEqual(model.getResolvedAt(1, 3), 0.1 + 0.2);
});

check("seq944: malformed formulas resolve to #ERROR!, unknown functions to #NAME?", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([["=1..2+3", "=1.2.3", "=SUM(A1", "=FOO(A1)", "=A1:B1"]]);
  strictEqual(model.getResolvedAt(0, 0), "#ERROR!");
  strictEqual(model.getResolvedAt(0, 1), "#ERROR!");
  strictEqual(model.getResolvedAt(0, 2), "#ERROR!");
  strictEqual(model.getResolvedAt(0, 3), "#NAME?");
  strictEqual(model.getResolvedAt(0, 4), "#VALUE!");
});

check("seq944: SUM/AVERAGE/COUNT/MIN/MAX over ranges and scalars; blank and text rules", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([
    [
      "1",
      "2",
      "text",
      null,
      "=SUM(A1:D1)",
      "=AVERAGE(A1:B1)",
      "=COUNT(A1:D1)",
      "=MIN(A1:B1, 10)",
      "=MAX(A1:B1)",
      "=AVG(A1:B1)",
      "=AVERAGE(C1:D1)",
      "=B1+1",
      "=D1+5",
    ],
  ]);
  strictEqual(model.getResolvedAt(0, 4), 3); // text and blank skipped
  strictEqual(model.getResolvedAt(0, 5), 1.5);
  strictEqual(model.getResolvedAt(0, 6), 2);
  strictEqual(model.getResolvedAt(0, 7), 1);
  strictEqual(model.getResolvedAt(0, 8), 2);
  strictEqual(model.getResolvedAt(0, 9), 1.5);
  strictEqual(model.getResolvedAt(0, 10), "#DIV/0!"); // average of no numbers
  strictEqual(model.getResolvedAt(0, 11), 3);
  strictEqual(model.getResolvedAt(0, 12), 5); // blank reads as 0 in arithmetic
});

check("seq944: division by zero and error propagation, left to right", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([["1", "0", "=A1/B1", "=C1+1", "=SUM(A1:C1)", "=1/0+BOGUS(A1)"]]);
  strictEqual(model.getResolvedAt(0, 2), "#DIV/0!");
  strictEqual(model.getResolvedAt(0, 3), "#DIV/0!"); // through the chain
  strictEqual(model.getResolvedAt(0, 4), "#DIV/0!"); // through a range aggregate
  strictEqual(model.getResolvedAt(0, 5), "#DIV/0!"); // first error wins over #NAME?
});

check("seq944: ranges clip to the grid instead of enumerating the spreadsheet", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([["1", "2", "=SUM(A1:B999)"]]);
  strictEqual(model.getResolvedAt(0, 2), 3);
  deepStrictEqual(model.dependenciesOf(0, 2), [
    { row: 0, col: 0 },
    { row: 0, col: 1 },
  ]);
});

check("seq944: cycles are named — members listed, dependents tainted, recovery on edit", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([["=B1+1", "=A1+1", "=A1*2", "5"]]);
  deepStrictEqual(model.cycleCells(), [
    { row: 0, col: 0 },
    { row: 0, col: 1 },
  ]);
  strictEqual(model.getResolvedAt(0, 0), "#CYCLE!");
  strictEqual(model.getResolvedAt(0, 1), "#CYCLE!");
  strictEqual(model.getResolvedAt(0, 2), "#CYCLE!"); // depends on the cycle
  ok(!model.cycleCells().some((c) => c.col === 2), "a dependent is not a cycle member");
  strictEqual(model.getResolvedAt(0, 3), "5"); // uninvolved cell untouched
  model.setCellRaw(0, 1, "10"); // break the cycle
  strictEqual(model.getResolvedAt(0, 0), 11);
  strictEqual(model.getResolvedAt(0, 2), 22);
  deepStrictEqual(model.cycleCells(), []);
  const self = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  self.rebuildFromMatrix([["=A1+1"]]);
  deepStrictEqual(self.cycleCells(), [{ row: 0, col: 0 }]);
  strictEqual(self.getResolvedAt(0, 0), "#CYCLE!");
});

check("seq944: dependency graph and chain recalculation order", () => {
  const model = createFormulaModel({ headerRows: 0, a1RowOffset: 0 });
  model.rebuildFromMatrix([["2", "=A1*3", "=B1+1", "=SUM(A1:C1)"]]);
  deepStrictEqual(model.dependentsOf(0, 0), [
    { row: 0, col: 1 },
    { row: 0, col: 3 },
  ]);
  deepStrictEqual(model.dependenciesOf(0, 2), [{ row: 0, col: 1 }]);
  const order = model.evaluationOrder().map((c) => c.col);
  ok(order.indexOf(1) < order.indexOf(2), `B before C: ${order}`);
  ok(order.indexOf(2) < order.indexOf(3), `C before SUM: ${order}`);
  model.setCellRaw(0, 0, "10");
  strictEqual(model.getResolvedAt(0, 1), 30);
  strictEqual(model.getResolvedAt(0, 2), 31);
  strictEqual(model.getResolvedAt(0, 3), 10 + 30 + 31);
  deepStrictEqual(
    model.lastRecalculated.map((c) => c.col),
    [1, 2, 3],
  );
  model.setCellsRaw([
    { row: 0, col: 0, value: "1" },
    { row: 0, col: 3, value: "=C1+100" },
  ]);
  strictEqual(model.getResolvedAt(0, 3), 104); // C1 recomputed to 4 first
});

check("seq944: shift-on-fill rewrites relative refs, keeps absolutes, clamps at the edge", () => {
  strictEqual(shiftFormulaReferences("=A1+B1", { rowDelta: 1 }), "=A2+B2");
  strictEqual(shiftFormulaReferences("=SUM(A1:B2)", { colDelta: 1 }), "=SUM(B1:C2)");
  strictEqual(shiftFormulaReferences("=$A1+B$1+$C$3", { rowDelta: 2, colDelta: 4 }), "=$A3+F$1+$C$3");
  strictEqual(shiftFormulaReferences("=A1", { rowDelta: -5 }), "=A1"); // clamped
  strictEqual(shiftFormulaReferences("=1E5+A1", { rowDelta: 1 }), "=1E5+A2"); // exponent untouched
  strictEqual(shiftFormulaReferences("=A1", {}), "=A1");
  strictEqual(shiftFormulaReferences("B1", { rowDelta: 1 }), "B1"); // no '=': untouched
  deepStrictEqual(extractReferences("=SUM($A1,B2:C3)", { a1RowOffset: 1 }), [
    { start: { row: 1, col: 0 }, end: { row: 1, col: 0 } },
    { start: { row: 2, col: 1 }, end: { row: 3, col: 2 } },
  ]);
});

check("seq944: adapter — set, resolve on source edit, identity when nothing changes", () => {
  const base = table(
    ["Title", "A", "B"],
    [
      [null, "2", "3"],
      [null, "4", "5"],
    ],
  );
  // C1 here is the formula cell itself; use B (first data column) reads only.
  const set = setCellFormula(base, 0, 2, "=B1*10");
  if ("error" in set) throw new Error(set.error);
  strictEqual(cell(set.data, 0, 2), "20");
  strictEqual(cellFormulaAt(set.data, 0, 2), "=B1*10");
  strictEqual(cell(set.data, 1, 2), "5"); // untouched row
  // A later source edit (the store funnel's resolve) flows through.
  const edited = resolveCellFormulas({
    ...set.data,
    rows: [
      ["x", "7", "3"],
      [null, "4", "5"],
    ],
  });
  strictEqual(cell(edited, 0, 2), "70");
  // No formulas / no change: the same object back.
  strictEqual(resolveCellFormulas(base), base);
  strictEqual(resolveCellFormulas(set.data), set.data);
  // A chain: the second formula reads the first formula cell, so order is honoured.
  const chained = setCellFormula(set.data, 1, 2, "=C1+B2");
  if ("error" in chained) throw new Error(chained.error);
  strictEqual(cell(chained.data, 1, 2), "24"); // C1=20, B2=4
  // parseCellFormula discriminates and names errors.
  ok("ast" in parseCellFormula("=B1+1"));
  const bad = parseCellFormula("=B1+");
  ok("error" in bad && bad.error.includes("could not be read"), JSON.stringify(bad));
});

check("seq944: setCellFormula refuses cycles loudly (direct and through a chain), leaving the table intact", () => {
  const base = table(
    ["Title", "A", "B"],
    [
      [null, "2", "3"],
      [null, "4", "5"],
    ],
  );
  const selfRef = setCellFormula(base, 0, 2, "=C1+1"); // C1 is itself
  ok("error" in selfRef && selfRef.error.includes("circular reference"), JSON.stringify(selfRef));
  const one = setCellFormula(base, 0, 2, "=C2+1"); // C1 reads C2 (plain 5)
  if ("error" in one) throw new Error(one.error);
  strictEqual(cell(one.data, 0, 2), "6");
  const indirect = setCellFormula(one.data, 1, 2, "=C1+1"); // C2 reading C1 closes the loop
  ok("error" in indirect && indirect.error.includes("circular reference"), JSON.stringify(indirect));
  if ("error" in indirect) {
    ok(indirect.error.includes("C1") && indirect.error.includes("C2"), indirect.error);
  }
  strictEqual(cellFormulaAt(one.data, 1, 2), undefined); // intact
  const unparsable = setCellFormula(base, 0, 2, "=B1+");
  ok("error" in unparsable && unparsable.error.includes("could not be read"), JSON.stringify(unparsable));
});

check("seq944: a calculated column refuses A1 formulas; the named engine is untouched", () => {
  const base = table(
    ["Title", "A"],
    [
      [null, "2"],
      [null, "4"],
    ],
  );
  const added = addCalculatedVariable(base, "B", "A * 2"); // named engine (existing)
  if ("error" in added) throw new Error(added.error);
  deepStrictEqual(
    added.data.rows.map((r) => r[2]),
    ["4", "8"],
  );
  const refused = setCellFormula(added.data, 0, 2, "=B1+1");
  ok("error" in refused && refused.error.includes("calculated variable"), JSON.stringify(refused));
  const cyclic = recomputeCalculated({
    ...base,
    columns: ["Title", "A", "B", "C"],
    rows: [
      [null, "1", null, null],
      [null, "2", null, null],
    ],
    calculated: [
      { name: "B", formula: "C + 1" },
      { name: "C", formula: "B + 1" },
    ],
  });
  ok(
    cyclic.calculated?.every((v) => v.error?.includes("circular reference")),
    JSON.stringify(cyclic.calculated),
  );
});

check("seq944: isA1FormulaText keeps the two '=' gestures apart; provenance reads as written", () => {
  for (const t of ["=B2+C2", "=SUM(B2:B5)", "=1+2", "=$B$1*2", "=B1"]) ok(isA1FormulaText(t), t);
  for (const t of ["=A+B", "=SUM(Response)", "=LOG10(Dose)", "B2+C2", "=", "=B1+"]) ok(!isA1FormulaText(t), t);
  const base = table(["Title", "A", "B"], [[null, "2", "3"]]);
  const set = setCellFormula(base, 0, 2, "=B1*10");
  if ("error" in set) throw new Error(set.error);
  strictEqual(formulaProvenance(set.data, 0, 2), "Formula: =B1*10 (depends on B1)");
  strictEqual(formulaProvenance(base, 0, 1), null);
  const ranged = setCellFormula(base, 0, 2, "=SUM(B1:B2)+1");
  if ("error" in ranged) throw new Error(ranged.error);
  strictEqual(formulaProvenance(ranged.data, 0, 2), "Formula: =SUM(B1:B2)+1 (depends on B1:B2)");
});

check("seq944: typing or filling over a formula cell takes the cell over (formula goes)", () => {
  const base = table(
    ["Title", "A", "B"],
    [
      [null, "2", "3"],
      [null, "4", "5"],
    ],
  );
  const set = setCellFormula(base, 0, 2, "=B1*10");
  if ("error" in set) throw new Error(set.error);
  const typed = writeBlock(set.data, 0, 2, [["99"]], "multiple");
  strictEqual(cell(typed, 0, 2), "99");
  strictEqual(cellFormulaAt(typed, 0, 2), undefined);
  strictEqual(resolveCellFormulas(typed), typed); // nothing left to resolve
});

check("seq944: structural edits carry formulas with their cells (insert rows, delete columns)", () => {
  const base = table(
    ["Title", "A", "B", "C"],
    [
      [null, "2", "3", "10"],
      [null, "4", "5", "20"],
    ],
  );
  const set = setCellFormula(base, 1, 3, "=B2+C2");
  if ("error" in set) throw new Error(set.error);
  strictEqual(cell(set.data, 1, 3), "9");
  const inserted = insertRows(set.data, 0, 1);
  strictEqual(cellFormulaAt(inserted, 2, 3), "=B2+C2"); // followed its cell down
  const shifted = deleteColumns(set.data, 1, 1); // delete A: formula cell moves C->B
  strictEqual(cellFormulaAt(shifted, 1, 2), "=B2+C2");
  const dropped = deleteColumns(set.data, 3, 1); // delete its own column
  strictEqual(cellFormulaAt(dropped, 1, 3), undefined);
  deepStrictEqual(
    remapCellFormulas(set.data, () => null),
    undefined,
  );
  // Fill-down shift + set (the grid's fill rule, at the pure level):
  const filled = setCellFormula(set.data, 0, 3, shiftFormulaReferences("=B2+C2", { rowDelta: -1 }));
  if ("error" in filled) throw new Error(filled.error);
  strictEqual(cellFormulaAt(filled.data, 0, 3), "=B1+C1");
  strictEqual(cell(filled.data, 0, 3), "5"); // B1=2 + C1=3
});

check("seq944: readCellFormulas drops hand-edited junk, keeps the readable", () => {
  deepStrictEqual(
    readCellFormulas(
      { "0,2": "=B1*10", "9,9": "=B1", "0,1": "not a formula", "1,1": 42, bad: "=B1", "0,1x": "=B1" },
      2,
      3,
    ),
    { "0,2": "=B1*10" },
  );
  deepStrictEqual(readCellFormulas({ "0,1": "B1+1" }, 2, 3), { "0,1": "=B1+1" }); // '=' restored
  strictEqual(readCellFormulas(null, 2, 3), undefined);
  strictEqual(readCellFormulas([], 2, 3), undefined);
});

check("seq944: formulas and values round-trip through .hlx, stale values re-derived on load", () => {
  const base = table(
    ["Title", "A", "B"],
    [
      [null, "2", "3"],
      [null, "4", "5"],
    ],
  );
  const set = setCellFormula(base, 0, 2, "=B1*10");
  if ("error" in set) throw new Error(set.error);
  const payload = {
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "MV",
        parentId: null,
        tableType: "multiple",
        data: set.data,
      } satisfies ProjectNode,
    },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  };
  const read = (text: string) => {
    const result = parseProjectFile(JSON.parse(text));
    if ("error" in result) throw new Error(result.error);
    return result.project.nodes.t1 as ProjectNode;
  };
  const loaded = read(serializeProjectFile(payload));
  deepStrictEqual(loaded.data?.cellFormulas, { "0,2": "=B1*10" });
  strictEqual(cell(loaded.data!, 0, 2), "20");
  // A hand-edited file holding a stale value opens with the formula's value.
  const stale = JSON.parse(serializeProjectFile(payload)) as Record<string, unknown>;
  const staleNodes = (stale.project as Record<string, unknown>).nodes as Record<string, Record<string, unknown>>;
  const staleData = staleNodes.t1.data as Record<string, unknown>;
  staleData.rows = [
    [null, "2", "999"],
    [null, "4", "5"],
  ];
  strictEqual(cell(read(JSON.stringify(stale)).data!, 0, 2), "20");
});

check("seq944: a range that includes the cell itself is a circular reference, refused at set time", () => {
  const base = table(["Title", "A", "B"], [[null, "2", "3"]]);
  const res = setCellFormula(base, 0, 2, "=SUM(B1:C1)"); // C1 is this cell
  ok("error" in res && res.error.includes("circular reference"), JSON.stringify(res));
});

check("seq944: a cyclic pair arriving by hand-edited data resolves to #CYCLE! on load (no hang, no refusal lost)", () => {
  const data: TableData = {
    ...table(["Title", "A", "B"], [
      [null, "1", null],
      [null, null, "4"],
    ]),
    cellFormulas: { "0,2": "=C2+1", "1,2": "=C1+1" },
  };
  const out = resolveCellFormulas(data);
  strictEqual(cell(out, 0, 2), "#CYCLE!");
  strictEqual(cell(out, 1, 2), "#CYCLE!");
});

let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn();
    // eslint-disable-next-line no-console
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    // eslint-disable-next-line no-console
    console.error(`FAIL - ${name}\n  ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  }
}
// eslint-disable-next-line no-console
console.log(`seq944: ${checks.length - failed}/${checks.length} checks passed`);
process.exitCode = failed ? 1 : 0;
