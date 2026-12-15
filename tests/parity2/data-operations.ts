// Lane parity2/data-operations pins — data operations.
// Run: node --import tsx tests/parity2/data-operations.ts
//
// GAP sections FAIL on origin/main and PASS on the lane head:
//   G1 live computed-table transforms sqrt / reciprocal / exp / square
//      (src/lib/transform.ts) — previously only a static Transform-data
//      results sheet existed for these (src/stats/column/transform-data.ts).
//   G2 hyperbolic functions in calculated variables (src/lib/calcvars.ts).
// REGRESSION sections PASS on both base and head (already-done pins):
//   R1 live log10 transform, R2 transpose exclusions, R3 nested IF.
//
// Reference values are textbook definitions written as literals:
//   sqrt: x^0.5 (x >= 0); reciprocal: 1/x (x != 0); exp: e^x; square: x^2.
//   sinh x = (e^x - e^-x)/2, cosh x = (e^x + e^-x)/2,
//   tanh x = (e^x - e^-x)/(e^x + e^-x), asinh x = ln(x + sqrt(x^2+1)),
//   acosh x = ln(x + sqrt(x^2-1)) (x >= 1), atanh x = ln((1+x)/(1-x))/2 (|x| < 1).
// Numeric comparison: relative tolerance 1e-9 (absolute 1e-12 near zero).
import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { transformTable } from "../../src/lib/transform";
import { readTable } from "../../src/lib/dataset";
import { addCalculatedVariable } from "../../src/lib/calcvars";
import { runTranspose } from "../../src/stats/column/transpose";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import type { ProjectNode, TableData } from "../../src/store/types";

const near = (got: string | null | undefined, want: number | null, what: string) => {
  if (want == null) return strictEqual(got ?? null, null, `${what}: want blank, got ${got}`);
  const n = got == null ? NaN : Number(got);
  ok(Number.isFinite(n), `${what}: want ${want}, got ${got}`);
  const tol = Math.max(1e-12, Math.abs(want) * 1e-9);
  ok(Math.abs(n - want) <= tol, `${what}: want ${want}, got ${got}`);
};
const col = (d: TableData, c: number) => d.rows.map((r) => r[c] ?? null);
const live = (d: TableData, type: "column" | "xy" | "grouped", kind: string, more = {}) =>
  transformTable(d, type, { from: "t", kind, ...more } as Parameters<typeof transformTable>[2]);

// ── G1: live transforms sqrt / reciprocal / exp / square ─────────────────
// A = [4, 0, -1, 2], B = [1, 0, -1, 1000].
const src: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    ["r1", "4", "1"],
    ["r2", "0", "0"],
    ["r3", "-1", "-1"],
    ["r4", "2", "1000"],
  ],
};
{
  const t = live(src, "column", "sqrt");
  near(col(t, 1)[0], 2, "sqrt(4)");
  near(col(t, 1)[1], 0, "sqrt(0)");
  near(col(t, 1)[2], null, "sqrt(-1) blank");
  near(col(t, 1)[3], 1.4142135623730951, "sqrt(2)");
  near(col(t, 2)[3], 31.622776601683793, "sqrt(1000)");
}
{
  const t = live(src, "column", "reciprocal");
  near(col(t, 1)[0], 0.25, "1/4");
  near(col(t, 1)[1], null, "1/0 blank");
  near(col(t, 1)[2], -1, "1/-1");
  near(col(t, 1)[3], 0.5, "1/2");
  near(col(t, 2)[3], 0.001, "1/1000");
}
{
  const t = live(src, "column", "exp");
  near(col(t, 1)[0], 54.598150033144236, "exp(4)");
  near(col(t, 1)[1], 1, "exp(0)");
  near(col(t, 1)[2], 0.36787944117144233, "exp(-1)");
  near(col(t, 1)[3], 7.38905609893065, "exp(2)");
  near(col(t, 2)[0], 2.718281828459045, "exp(1)");
  near(col(t, 2)[3], null, "exp(1000) blank (overflow)");
}
{
  const t = live(src, "column", "square");
  near(col(t, 1)[0], 16, "4^2");
  near(col(t, 1)[1], 0, "0^2");
  near(col(t, 1)[2], 1, "(-1)^2");
  near(col(t, 1)[3], 4, "2^2");
  near(col(t, 2)[3], 1000000, "1000^2");
  const big: TableData = { columns: ["Title", "A"], rows: [["r1", "1e200"]] };
  near(col(live(big, "column", "square"), 1)[0], null, "(1e200)^2 blank (overflow)");
}
// Exclusions: the mark and the (transformed) value both stay.
{
  const ex: TableData = { ...src, excluded: ["0,1"] };
  const t = live(ex, "column", "sqrt");
  deepStrictEqual(t.excluded, ["0,1"]);
  near(col(t, 1)[0], 2, "excluded sqrt(4) still transformed");
}
// XY: X is never transformed; row titles stay.
{
  const xy: TableData = {
    columns: ["Title", "X", "A"],
    rows: [
      [null, "0", "2"],
      [null, "-1", "4"],
    ],
  };
  const t = live(xy, "xy", "sqrt");
  deepStrictEqual(col(t, 1), ["0", "-1"]);
  near(col(t, 2)[0], 1.4142135623730951, "xy sqrt(2)");
  near(col(t, 2)[1], 2, "xy sqrt(4)");
}
// Round-trip: a sqrt computed table survives .hlx serialize/parse with its
// transform kind and recomputed values (parse recomputes from the source).
{
  const sourceNode: ProjectNode = {
    id: "t1", type: "table", name: "Src", parentId: null, tableType: "column", data: src,
  };
  const sqrtNode: ProjectNode = {
    id: "t2", type: "table", name: "Src, sqrt", parentId: null, tableType: "column",
    data: live(src, "column", "sqrt"),
    transform: { from: "t1", kind: "sqrt" } as ProjectNode["transform"],
  };
  const text = serializeProjectFile({
    nodes: { t1: sourceNode, t2: sqrtNode },
    rootOrder: ["t1", "t2"],
    childOrder: {},
    activeNodeId: "t1",
  });
  const reread = parseProjectFile(JSON.parse(text));
  ok(!("error" in reread), "round-trip parses");
  if ("error" in reread) throw new Error(String(reread.error));
  const node = reread.project.nodes.t2;
  strictEqual(node?.transform?.kind, "sqrt");
  near(col(node!.data!, 1)[3], 1.4142135623730951, "round-trip sqrt(2)");
  near(col(node!.data!, 1)[2], null, "round-trip sqrt(-1) blank");
}

// ── G2: hyperbolic functions in calculated variables ─────────────────────
// A = [0, 0.5, 1, 2, 1000].
const calcBase: TableData = {
  columns: ["Title", "A"],
  rows: [
    ["r1", "0"],
    ["r2", "0.5"],
    ["r3", "1"],
    ["r4", "2"],
    ["r5", "1000"],
  ],
};
const calcCol = (formula: string): (string | null)[] => {
  const added = addCalculatedVariable(calcBase, "F", formula);
  if (!("data" in added)) throw new Error(`${formula} should be accepted: ${added.error}`);
  return col(added.data, 2);
};
const calcNear = (formula: string, wants: (number | null)[]) => {
  const got = calcCol(formula);
  wants.forEach((w, i) => near(got[i], w, `${formula} row ${i + 1}`));
};
calcNear("SINH(A)", [0, 0.5210953054937474, 1.1752011936438014, 3.626860407847019, null]);
calcNear("COSH(A)", [1, 1.1276259652063807, 1.5430806348152437, 3.7621956910836314, null]);
calcNear("TANH(A)", [0, 0.46211715726000974, 0.7615941559557649, 0.9640275800758169, 1]);
calcNear("ASINH(A)", [0, 0.48121182505960347, 0.881373587019543, 1.4436354751788103, 7.600902709541988]);
calcNear("ACOSH(A)", [null, null, 0, 1.3169578969248166, 7.600902209541989]);
calcNear("ATANH(A)", [0, 0.5493061443340548, null, null, null]);

// ── R1 (regression, already done): live log10 keeps its values ────────────
{
  const t = live(src, "column", "log10");
  near(col(t, 1)[0], 0.6020599913279624, "log10(4)");
  near(col(t, 1)[1], null, "log10(0) blank");
  near(col(t, 1)[3], 0.3010299956639812, "log10(2)");
}

// ── R2 (regression, already done): transpose blanks excluded cells ────────
{
  const d: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "5", "hi"],
      ["r2", "7", "3"],
    ],
    excluded: ["0,1"], // A's 5 in row r1
  };
  const table = readTable(d);
  const out = await runTranspose(table.columns, table.titles);
  if ("error" in out) throw new Error(`transpose failed: ${out.error}`);
  if (!out.transposed) throw new Error("transpose produced no table");
  deepStrictEqual(out.transposed.rows, [
    ["A", null, 7],
    ["B", "hi", 3],
  ]);
}

// ── R3 (regression, already done): nested IF in a calculated variable ─────
{
  const d: TableData = {
    columns: ["Title", "A"],
    rows: [
      ["r1", "-2"],
      ["r2", "0"],
      ["r3", "5"],
    ],
  };
  const added = addCalculatedVariable(d, "F", "IF(A > 0, IF(A > 3, 30, 3), -1)");
  if (!("data" in added)) throw new Error(`nested IF rejected: ${added.error}`);
  deepStrictEqual(col(added.data, 2), ["-1", "-1", "30"]);
}

console.log("parity2/data-operations: all pins pass (G1 live sqrt/reciprocal/exp/square, G2 hyperbolics, R1-R3 regressions)");
