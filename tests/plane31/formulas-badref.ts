/// <reference types="node" />
// Plane31 lane B (phase-1 remainder): the A1 formula engine shipped in
// seq 944 (#364, 2.8.0) already carries the dependency graph, cycle
// detection, recalculation, SUM/AVERAGE/COUNT/MIN/MAX, provenance and the
// .hlx round-trip. What it did NOT do loudly: a reference to a cell
// outside the table, and arithmetic on a text cell, both silently read
// as 0. These pins close that remainder — bad refs resolve to #REF! in
// the cell (never silent 0) and propagate like the other formula errors,
// text operands resolve to #VALUE!, while the pinned rules that still
// hold (blank-in-bounds reads as 0 in arithmetic, aggregates skip text,
// PARTIALLY out-of-bounds ranges clip to the grid) are re-pinned so the
// fix cannot quietly walk them back.
//
//   node --import tsx tests/plane31/formulas-badref.ts
//
// Exits 1 on any failure.
import { ok, strictEqual } from "node:assert/strict";
import {
  createFormulaModel,
  formulaProvenance,
  isA1FormulaText,
  isFormulaError,
  resolveCellFormulas,
  setCellFormula,
  cellFormulaAt,
} from "../../src/lib/formula-engine";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import type { ProjectNode, TableData } from "../../src/store/types";

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);

const table = (columns: string[], rows: (string | null)[][]): TableData => ({ columns, rows });
const cell = (data: TableData, r: number, c: number): string | null => data.rows[r]?.[c] ?? null;
const model1 = (rows: (string | null)[][]) => {
  const m = createFormulaModel({ headerRows: 1, a1RowOffset: 1 });
  m.rebuildFromMatrix([["Title", "A", "B", "C"], ...rows]);
  return m;
};

check("plane31: a bad single ref (column past the table, row past the table) is #REF! in cell, never silent 0", () => {
  const m = model1([
    ["r1", "2", "=Z1+1", "=B99+1"],
    ["r2", "4", "=Z99", "=-Z1"],
  ]);
  strictEqual(m.getResolvedAt(1, 2), "#REF!"); // Z1: column 25 in a 4-column table
  strictEqual(m.getResolvedAt(1, 3), "#REF!"); // B99: row 99 in a 2-data-row table
  strictEqual(m.getResolvedAt(2, 2), "#REF!"); // bare bad ref
  strictEqual(m.getResolvedAt(2, 3), "#REF!"); // unary propagates the bad ref
  ok(isFormulaError("#REF!"), "#REF! is a formula error value");
  ok(isA1FormulaText("=Z99+1"), "a bad-ref formula is still this engine's gesture");
});

check("plane31: setCellFormula materializes #REF! in the cell and keeps the formula (loud, inspectable)", () => {
  const base = table(["Title", "A", "B"], [[null, "2", "3"], [null, "4", "5"]]);
  for (const f of ["=Z1+1", "=B99+1", "=SUM(Z9)"]) {
    const set = setCellFormula(base, 0, 2, f);
    if ("error" in set) throw new Error(`${f}: ${set.error}`);
    strictEqual(cell(set.data, 0, 2), "#REF!", f);
    strictEqual(cellFormulaAt(set.data, 0, 2), f, f);
    strictEqual(formulaProvenance(set.data, 0, 2), `Formula: ${f} (depends on ${f.includes("Z9") ? "Z9" : f.includes("Z1") ? "Z1" : "B99"})`, f);
  }
});

check("plane31: #REF! propagates through chains and aggregates, first error in reading order wins", () => {
  const m = model1([
    ["r1", "2", "=Z1+1", "=C1+1"], // D1 reads the #REF! cell C1
    ["r2", "4", "=SUM(C1:C1)", "=SUM(Z9,1/0)"],
    ["r3", "6", "=SUM(1/0,Z9)", "=MIN(B77)"],
  ]);
  strictEqual(m.getResolvedAt(1, 3), "#REF!"); // through the chain
  strictEqual(m.getResolvedAt(2, 2), "#REF!"); // through a range aggregate
  strictEqual(m.getResolvedAt(2, 3), "#REF!"); // bad ref met first
  strictEqual(m.getResolvedAt(3, 2), "#DIV/0!"); // division met first
  strictEqual(m.getResolvedAt(3, 3), "#REF!"); // MIN of a bad ref, not silent 0
});

check("plane31: a range wholly outside the table is #REF!; a range reaching past the edge still clips (seq944 pin kept)", () => {
  const m = model1([
    ["r1", "2", "=SUM(Z1:Z9)", "=SUM(A1:B999)"],
    ["r2", "4", "=COUNT(Z1:Z9)", "=SUM(B99:B100)"],
  ]);
  strictEqual(m.getResolvedAt(1, 2), "#REF!"); // wholly outside
  strictEqual(m.getResolvedAt(1, 3), 2 + 4); // partially out: clips, overshoot ranges stay legal
  strictEqual(m.getResolvedAt(2, 2), "#REF!"); // COUNT of nothing-in-grid is the bad range, not 0
  strictEqual(m.getResolvedAt(2, 3), "#REF!"); // rows 99-100 never existed
});

check("plane31: arithmetic on a text cell is #VALUE! (never silent 0); blank-in-bounds and aggregate text-skip unchanged", () => {
  const m = model1([
    ["r1", "hello", "=B1+1", "=-B1"],
    ["r2", "5", "=B1*2", "=SUM(B1:B2)"],
    ["r3", null, "=B3+7", "=C1+1"],
  ]);
  strictEqual(m.getResolvedAt(1, 2), "#VALUE!"); // text + 1
  strictEqual(m.getResolvedAt(1, 3), "#VALUE!"); // unary minus on text (was -0)
  strictEqual(m.getResolvedAt(2, 2), "#VALUE!"); // text * 2
  strictEqual(m.getResolvedAt(2, 3), 5); // SUM over a range still skips text (seq944 rule)
  strictEqual(m.getResolvedAt(3, 2), 7); // blank in-bounds reads as 0 in arithmetic (seq944 rule)
  strictEqual(m.getResolvedAt(3, 3), "#VALUE!"); // #VALUE! propagates through a dependent
});

check("plane31: a bad ref heals when the table grows to hold it (recalc through the store funnel's resolve)", () => {
  const base = table(["Title", "A", "B"], [[null, "2", "3"], [null, "4", "5"]]);
  const set = setCellFormula(base, 0, 2, "=B3+1"); // only 2 data rows yet
  if ("error" in set) throw new Error(set.error);
  strictEqual(cell(set.data, 0, 2), "#REF!");
  const grown = resolveCellFormulas({
    ...set.data,
    rows: [...set.data.rows, [null, "10", null]],
  });
  strictEqual(cell(grown, 0, 2), "11"); // B3 now exists with 10
});

check("plane31: ordinary recalc still flows — editing a source recomputes the formula column (seq944 behaviour kept)", () => {
  const base = table(["Title", "A", "B"], [[null, "2", "3"], [null, "4", "5"]]);
  const set = setCellFormula(base, 0, 2, "=B1*10");
  if ("error" in set) throw new Error(set.error);
  strictEqual(cell(set.data, 0, 2), "20");
  const edited = resolveCellFormulas({ ...set.data, rows: [[null, "7", "3"], [null, "4", "5"]] });
  strictEqual(cell(edited, 0, 2), "70");
  strictEqual(resolveCellFormulas(base), base); // no formulas: identical object, nothing recomputed
});

check("plane31: cycles stay loud — refused at set time, #CYCLE! in cell when arriving by hand-edited data", () => {
  const base = table(["Title", "A", "B"], [[null, "2", "3"], [null, "4", "5"]]);
  const selfRef = setCellFormula(base, 0, 2, "=C1+1");
  ok("error" in selfRef && selfRef.error.includes("circular reference"), JSON.stringify(selfRef));
  const cyclic: TableData = {
    ...table(["Title", "A", "B"], [[null, "1", null], [null, null, "4"]]),
    cellFormulas: { "0,2": "=C2+1", "1,2": "=C1+1" },
  };
  const out = resolveCellFormulas(cyclic);
  strictEqual(cell(out, 0, 2), "#CYCLE!");
  strictEqual(cell(out, 1, 2), "#CYCLE!");
});

check("plane31: a #REF! formula round-trips through .hlx and its value re-derives on load", () => {
  const base = table(["Title", "A", "B"], [[null, "2", "3"], [null, "4", "5"]]);
  const set = setCellFormula(base, 0, 2, "=Z1+1");
  if ("error" in set) throw new Error(set.error);
  const payload = {
    nodes: { t1: { id: "t1", type: "table", name: "MV", parentId: null, tableType: "multiple", data: set.data } satisfies ProjectNode },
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
  strictEqual(loaded.data?.cellFormulas?.["0,2"], "=Z1+1");
  strictEqual(cell(loaded.data!, 0, 2), "#REF!");
  // A hand-edited stale value never stands: the formula re-derives on load.
  const stale = JSON.parse(serializeProjectFile(payload)) as Record<string, unknown>;
  const staleNodes = (stale.project as Record<string, unknown>).nodes as Record<string, Record<string, unknown>>;
  (staleNodes.t1.data as Record<string, unknown>).rows = [[null, "2", "999"], [null, "4", "5"]];
  strictEqual(cell(read(JSON.stringify(stale)).data!, 0, 2), "#REF!");
});

let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL - ${name}\n  ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  }
}
console.log(`plane31 formulas-badref: ${checks.length - failed}/${checks.length} checks passed`);
process.exitCode = failed ? 1 : 0;
