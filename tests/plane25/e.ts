/// <reference types="node" />
// Lane E pins, Round 25 (FlowJo beyond #345, comp4).
// Run: node --import tsx tests/plane25/e.ts
//
// Base origin/main 312730da (2.7.3). Frozen #343-#348 untouched; this
// lane adds NEW files only (tests/ui/headless-flow-comp4.spec.ts,
// this pin) plus one minimal TS production fix named below.
//
// COORDINATION CHOICE: this lane AVOIDS src-tauri/src/flow.rs edits
// entirely (Lane C also touches flow.rs spillover). Any Rust-side
// defect found is REPORTED for Lane C / Atlas, never fixed here.
//
// Sample hunt verdict (re-checked Round 25): still NO usable
// clearly-public real compensation sample offline. Evidence: the 17
// committed tests/testdata/fcs/ fixtures are hand-built synthetics;
// $HOME/workspace/.helix-flowjo/corpus/ is absent on this machine;
// docs carry no sample download link. All Round-25 data is
// runtime/deterministically generated — no blob, no download.
//
// DEFECT (FAIL base / PASS head): `resolvePopulationIndices`
// (src/flow/stats.ts) evaluates boolean predicates without the arity
// checks `validateGatingTree` (src/flow/gating.ts) enforces, and
// production callers reach it unvalidated (mcp-flow stats path:
// parsePopulations -> resolvePopulationIndices, no validator call).
// Base behaviour: NOT over [] throws a raw TypeError ("Cannot read
// properties of undefined"), NOT over [a,b] silently uses only a,
// AND/OR over one operand silently degenerate to that operand, a
// repeated operand silently evaluates. The fix refuses all four by
// the validator's own wording inside the resolver.
//
// CONTROL shapes beyond #325/#333/#345 (PASS base and head):
//  - 4-fluor spillover (BV605 added) vs a generic Laplace oracle.
//  - Degenerate/identity matrices refused/applied BY NAME:
//    singular, zero, empty fluor list, duplicate fluorochrome,
//    unknown fluorochrome, ragged rows, non-finite entries; identity
//    applies exactly; 1x1 [[2]] halves; uniformly tiny [[1e-13,0],
//    [0,1e-13]] still inverts (bug16-C5 relative pivot); a FITC/PE
//    permutation matrix swaps exactly.
//  - 7-level hierarchy (All -> FITC+ -> DP -> TP -> QUAD -> FSC-lo
//    -> boolean AND) + wide fan-out (6 root children, 4 FITC+
//    children) + %Total chain product over four links, exported
//    table cells by header name. Independent oracle counts come
//    from construction, never from the engine under test.
import { ok } from "node:assert/strict";

import {
  compensateColumns,
  invertMatrix,
  validateSpillover,
} from "../../src/flow/compensation";
import { createPopulation, validateGatingTree } from "../../src/flow/gating";
import type { FlowPopulationRef } from "../../src/flow/sample";
import {
  buildPopulationStatsTable,
  computePopulationStats,
  resolvePopulationIndices,
} from "../../src/flow/stats";

let passed = 0;
let failed = 0;
const check = (label: string, cond: boolean, detail?: string) => {
  try {
    ok(cond, detail ? `${label} (${detail})` : label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const runs: Promise<void>[] = [];
const run = (name: string, fn: () => void | Promise<void>) => {
  runs.push(
    (async () => {
      try {
        await fn();
      } catch (e) {
        failed++;
        console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
      }
    })(),
  );
};
const near = (got: number, want: number, tol: number) => Math.abs(got - want) < tol;
const throwsNamed = (label: string, fn: () => unknown, pattern: RegExp) => {
  let msg = "<no throw>";
  try {
    fn();
  } catch (e) {
    msg = e instanceof Error ? e.message : String(e);
  }
  check(label, pattern.test(msg), msg);
};

const FLUORS = ["FITC-A", "PE-A", "APC-A", "BV605-A"];
const PARAMS = ["FSC-A", "SSC-A", ...FLUORS];
const SPILL4 = [
  [1.0, 0.15, 0.02, 0.01],
  [0.08, 1.0, 0.1, 0.03],
  [0.01, 0.03, 1.0, 0.12],
  [0.02, 0.01, 0.05, 1.0],
];
const IDENTITY4 = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
];

/** Independent oracle inverse: Laplace det/cofactor (generic n) —
 *  deliberately NOT the app's Gauss-Jordan invertMatrix. */
function oracleInverse(m: number[][]): number[][] {
  const det = (a: number[][]): number => {
    const n = a.length;
    if (n === 1) return a[0][0];
    let d = 0;
    for (let j = 0; j < n; j++) {
      const minor = a.slice(1).map((row) => row.filter((_, c) => c !== j));
      d += (j % 2 === 0 ? 1 : -1) * a[0][j] * det(minor);
    }
    return d;
  };
  const d = det(m);
  const n = m.length;
  const inv: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const minor = m.filter((_, r) => r !== j).map((row) => row.filter((_, c) => c !== i));
      inv[i][j] = (((i + j) % 2 === 0 ? 1 : -1) * det(minor)) / d;
    }
  }
  return inv;
}
const oracleApply = (obs: number[], mat: number[][]): number[] => {
  const inv = oracleInverse(mat);
  return obs.map((_, i) => obs.reduce((s, v, j) => s + v * inv[j][i], 0));
};

// --- CONTROL: src compensation vs Laplace oracle, 4 fluors -------------
run("oracle-4fluor", () => {
  const inv = oracleInverse(SPILL4);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = SPILL4[i].reduce((s, x, k) => s + x * inv[k][j], 0);
      check(`oracle SPILL4 x inv = I [${i}][${j}]`, near(v, i === j ? 1 : 0, 1e-12), `${v}`);
    }
  }
  const truth = [10000, 8000, 12000, 9000];
  const obs = [0, 1, 2, 3].map((i) => truth.reduce((s, t, j) => s + t * SPILL4[j][i], 0));
  const cols = PARAMS.map((name) => {
    if (name === "FSC-A") return Float32Array.from([50000]);
    if (name === "SSC-A") return Float32Array.from([20000]);
    return Float32Array.from([obs[FLUORS.indexOf(name)]]);
  });
  const out = compensateColumns(cols, PARAMS, FLUORS, SPILL4);
  truth.forEach((w, i) => {
    check(`src 4-fluor compensate fluor ${i}`, near(out[2 + i][0], w, 1e-2), `got ${out[2 + i][0]} want ${w}`);
  });
});

// --- CONTROL: degenerate / identity matrices, named loud behaviour -----
run("degenerate-matrices", () => {
  const dupRows = [
    [1, 0.15, 0.02, 0.01],
    [1, 0.15, 0.02, 0.01],
    [0.01, 0.03, 1, 0.12],
    [0.02, 0.01, 0.05, 1],
  ];
  throwsNamed("singular (duplicate rows) refused by name", () => validateSpillover(FLUORS, dupRows, PARAMS), /singular/);
  throwsNamed("zero matrix refused by name", () => invertMatrix([[0, 0], [0, 0]]), /singular/);
  throwsNamed("empty fluor list refused by name", () => validateSpillover([], [], PARAMS), /at least one fluorochrome/);
  throwsNamed(
    "duplicate fluorochrome refused by name",
    () => validateSpillover(["FITC-A", "FITC-A"], [[1, 0], [0, 1]], PARAMS),
    /must not repeat/,
  );
  throwsNamed(
    "unknown fluorochrome refused by name",
    () => validateSpillover(["NOPE-A"], [[1]], PARAMS),
    /not a parameter/,
  );
  throwsNamed(
    "ragged matrix refused by name",
    () => validateSpillover(["FITC-A", "PE-A"], [[1, 0], [0]], PARAMS),
    /square/,
  );
  throwsNamed(
    "non-finite entry refused by name",
    () => invertMatrix([[1, Number.NaN], [0, 1]]),
    /finite/,
  );
  throwsNamed("empty matrix refused by name", () => invertMatrix([]), /must not be empty/);

  // Identity applies exactly (not silently skipped).
  const rawCols = PARAMS.map((_name, pi) => Float32Array.from([10 + pi, 20 + pi]));
  const identOut = compensateColumns(rawCols, PARAMS, FLUORS, IDENTITY4);
  check(
    "identity compensation is exact passthrough",
    identOut.every((col, pi) => col[0] === rawCols[pi][0] && col[1] === rawCols[pi][1]),
  );
  const identInv = invertMatrix(IDENTITY4);
  check(
    "identity inverse is identity",
    identInv.every((row, i) => row.every((v, j) => v === (i === j ? 1 : 0))),
  );
  // 1x1 [[2]] halves exactly.
  const oneOut = compensateColumns(rawCols, PARAMS, ["FITC-A"], [[2]]);
  check("1x1 [[2]] halves FITC-A", oneOut[2][0] === rawCols[2][0] / 2 && oneOut[2][1] === rawCols[2][1] / 2);
  check("1x1 leaves PE-A raw", oneOut[3][0] === rawCols[3][0]);
  // Uniformly tiny but conditioned: relative pivot must not refuse.
  const tinyInv = invertMatrix([
    [1e-13, 0],
    [0, 1e-13],
  ]);
  check("tiny [[1e-13,0],[0,1e-13]] inverts to 1e13 diagonal", near(tinyInv[0][0], 1e13, 1e3) && near(tinyInv[1][1], 1e13, 1e3), JSON.stringify(tinyInv));
  // Permutation (swap FITC/PE sources) swaps exactly.
  const perm = [
    [0, 1, 0, 0],
    [1, 0, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  const permOut = compensateColumns(rawCols, PARAMS, FLUORS, perm);
  check(
    "permutation swaps FITC-A/PE-A exactly",
    permOut[2][0] === rawCols[3][0] && permOut[3][0] === rawCols[2][0] && permOut[4][0] === rawCols[4][0],
  );
});

// --- DEFECT: boolean arity inside resolvePopulationIndices -------------
// The validator already refuses these (control below); the resolver
// itself must refuse by the same names because production paths
// (mcp-flow stats, viewer) call it without the validator.
run("boolean-arity-defect", () => {
  const cols = [Float32Array.from([1, 2, 3, 4])];
  const names = ["FSC-A"];
  const root: FlowPopulationRef = { id: "all", name: "All events", parentId: null };
  const hi: FlowPopulationRef = {
    id: "hi",
    name: "HI",
    parentId: "all",
    predicate: { kind: "range", param: "FSC-A", min: 3 },
  };
  const lo: FlowPopulationRef = {
    id: "lo",
    name: "LO",
    parentId: "all",
    predicate: { kind: "range", param: "FSC-A", max: 2 },
  };
  const withBool = (op: "and" | "or" | "not", ids: string[]): FlowPopulationRef[] => [
    root,
    hi,
    lo,
    { id: "b", name: "BOOL", parentId: "all", predicate: { kind: "boolean", op, populationIds: ids } },
  ];

  // Controls: the shared validator refuses each shape by name.
  throwsNamed("control: validator refuses NOT over []", () => validateGatingTree(withBool("not", [])), /NOT takes exactly one/);
  throwsNamed("control: validator refuses AND over [hi]", () => validateGatingTree(withBool("and", ["hi"])), /need at least two/);
  throwsNamed("control: validator refuses repeated operand", () => validateGatingTree(withBool("and", ["hi", "hi"])), /repeats a boolean operand/);
  throwsNamed(
    "control: createPopulation append path also validates refs",
    () => createPopulation([root], { id: "x", name: "X", parentId: "all", predicate: { kind: "boolean", op: "not", populationIds: ["ghost"] } }),
    /unknown population "ghost"/,
  );

  // DEFECT pins: the resolver must refuse the same shapes by name.
  throwsNamed(
    "DEFECT: resolver refuses NOT over [] by name (base: raw TypeError)",
    () => resolvePopulationIndices(cols, names, withBool("not", [])),
    /uses NOT over 0 populations — NOT takes exactly one/,
  );
  throwsNamed(
    "DEFECT: resolver refuses NOT over [hi,lo] by name (base: silently uses hi)",
    () => resolvePopulationIndices(cols, names, withBool("not", ["hi", "lo"])),
    /uses NOT over 2 populations — NOT takes exactly one/,
  );
  throwsNamed(
    "DEFECT: resolver refuses AND over [hi] by name (base: silently degenerates)",
    () => resolvePopulationIndices(cols, names, withBool("and", ["hi"])),
    /uses AND over 1 populations — AND \/ OR need at least two/,
  );
  throwsNamed(
    "DEFECT: resolver refuses OR over [] by name (base: silently empty)",
    () => resolvePopulationIndices(cols, names, withBool("or", [])),
    /uses OR over 0 populations — AND \/ OR need at least two/,
  );
  throwsNamed(
    "DEFECT: resolver refuses repeated operand by name (base: silently evaluates)",
    () => resolvePopulationIndices(cols, names, withBool("and", ["hi", "hi"])),
    /repeats a boolean operand/,
  );
});

// --- CONTROL: 7-level hierarchy + wide fan-out + %Total chain ----------
run("deep7-wide-stats", () => {
  // Deterministic rows by construction (same populations as the E2E):
  // [count, FITC, PE, APC, BV medians, FSC median]
  const pops: [number, [number, number, number, number], number][] = [
    [700, [100, 100, 100, 100], 50000],
    [400, [10000, 100, 100, 100], 50000],
    [200, [100, 8000, 100, 100], 50000],
    [100, [100, 100, 12000, 100], 50000],
    [100, [100, 100, 100, 9000], 50000],
    [200, [10000, 8000, 100, 100], 50000],
    [150, [10000, 8000, 12000, 100], 50000],
    [150, [10000, 8000, 12000, 9000], 5000],
  ];
  const factors = [0.9, 1.0, 1.1, 0.95, 1.05];
  const obsCols: Float32Array[] = PARAMS.map(() => new Float32Array(2000));
  let idx = 0;
  for (const [count, medians, fscMedian] of pops) {
    for (let k = 0; k < count; k++, idx++) {
      const truth = medians.map((m) => m * factors[idx % factors.length]);
      const obs = [0, 1, 2, 3].map((i) => truth.reduce((s, t, j) => s + t * SPILL4[j][i], 0));
      obsCols[0][idx] = fscMedian * factors[idx % factors.length];
      obsCols[1][idx] = 20000;
      obsCols[2][idx] = obs[0];
      obsCols[3][idx] = obs[1];
      obsCols[4][idx] = obs[2];
      obsCols[5][idx] = obs[3];
    }
  }
  const compCols = compensateColumns(obsCols, PARAMS, FLUORS, SPILL4);
  // Oracle sanity: compensated row 1850 (first QUAD) recovers truth*factor.
  const quadTruth = [10000, 8000, 12000, 9000].map((m) => m * factors[1850 % factors.length]);
  quadTruth.forEach((w, i) => {
    check(`oracle QUAD row fluor ${i}`, near(compCols[2 + i][1850], w, 0.02 + 1e-3 * w), `got ${compCols[2 + i][1850]} want ${w}`);
  });
  const oracleRow = oracleApply([obsCols[2][1850], obsCols[3][1850], obsCols[4][1850], obsCols[5][1850]], SPILL4);
  oracleRow.forEach((w, i) => {
    check(`src vs Laplace QUAD row fluor ${i}`, near(compCols[2 + i][1850], w, 0.02 + 1e-4 * Math.abs(w)));
  });

  const hierarchy: FlowPopulationRef[] = [
    { id: "all", name: "All events", parentId: null },
    { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
    { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
    { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
    { id: "bv", name: "BV605+", parentId: "all", predicate: { kind: "range", param: "BV605-A", min: 1000 } },
    { id: "notfitc", name: "NOT-FITC", parentId: "all", predicate: { kind: "boolean", op: "not", populationIds: ["fitc"] } },
    { id: "anyf", name: "ANYFLUOR", parentId: "all", predicate: { kind: "boolean", op: "or", populationIds: ["fitc", "bv"] } },
    { id: "dp", name: "FITC+PE+", parentId: "fitc", predicate: { kind: "range", param: "PE-A", min: 1000 } },
    { id: "fitconly", name: "FITC-only", parentId: "fitc", predicate: { kind: "range", param: "PE-A", max: 1000 } },
    { id: "fitcnotpe", name: "FITC-NOTPE", parentId: "fitc", predicate: { kind: "boolean", op: "not", populationIds: ["pe"] } },
    { id: "fitcandapc", name: "FITC-AND-APC", parentId: "fitc", predicate: { kind: "boolean", op: "and", populationIds: ["fitc", "apc"] } },
    { id: "tp", name: "FITC+PE+APC+", parentId: "dp", predicate: { kind: "range", param: "APC-A", min: 1000 } },
    { id: "quad", name: "QUAD+", parentId: "tp", predicate: { kind: "range", param: "BV605-A", min: 1000 } },
    { id: "tpbvneg", name: "TP-BVneg", parentId: "tp", predicate: { kind: "range", param: "BV605-A", max: 1000 } },
    { id: "fsclo", name: "QUAD-FSClo", parentId: "quad", predicate: { kind: "range", param: "FSC-A", max: 20000 } },
    { id: "deep7", name: "DEEP7", parentId: "fsclo", predicate: { kind: "boolean", op: "and", populationIds: ["fitc", "bv"] } },
  ];
  // Child-first ordering: resolution must not depend on list order.
  const reversed = [...hierarchy].reverse();
  const indices = resolvePopulationIndices(compCols, PARAMS, reversed);
  const stats = computePopulationStats(compCols, PARAMS, reversed, indices);
  const byName = new Map(stats.map((s) => [s.name, s]));
  const want: Record<string, [number, number, number]> = {
    "All events": [2000, 100, 100],
    "FITC+": [900, 45, 45],
    "PE+": [700, 35, 35],
    "APC+": [400, 20, 20],
    "BV605+": [250, 12.5, 12.5],
    "NOT-FITC": [1100, 55, 55],
    ANYFLUOR: [1000, 50, 50],
    "FITC+PE+": [500, 55.55555555555556, 25],
    "FITC-only": [400, 44.44444444444444, 20],
    "FITC-NOTPE": [400, 44.44444444444444, 20],
    "FITC-AND-APC": [300, 33.333333333333336, 15],
    "FITC+PE+APC+": [300, 60, 15],
    "QUAD+": [150, 50, 7.5],
    "TP-BVneg": [150, 50, 7.5],
    "QUAD-FSClo": [150, 100, 7.5],
    DEEP7: [150, 100, 7.5],
  };
  for (const [name, [count, pctParent, pctTotal]] of Object.entries(want)) {
    const got = byName.get(name);
    check(`deep ${name} count`, got?.count === count, `got ${got?.count} want ${count}`);
    check(`deep ${name} %Parent`, got !== undefined && near(got.pctParent, pctParent, 1e-9), `got ${got?.pctParent} want ${pctParent}`);
    check(`deep ${name} %Total`, got !== undefined && near(got.pctTotal, pctTotal, 1e-9), `got ${got?.pctTotal} want ${pctTotal}`);
  }
  check("wide root fan-out: FITC+ + NOT-FITC = All", (byName.get("FITC+")?.count ?? -1) + (byName.get("NOT-FITC")?.count ?? -1) === 2000);
  check("FITC+ children partition: FITC-only + DP = FITC+", (byName.get("FITC-only")?.count ?? -1) + (byName.get("FITC+PE+")?.count ?? -1) === 900);
  check("TP children partition: QUAD + TP-BVneg = TP", (byName.get("QUAD+")?.count ?? -1) + (byName.get("TP-BVneg")?.count ?? -1) === 300);
  check("boolean twin: FITC-NOTPE = FITC-only", byName.get("FITC-NOTPE")?.count === byName.get("FITC-only")?.count);
  // %Total chain over four links from returned counts.
  const chain =
    ((byName.get("QUAD+")?.count ?? 0) / (byName.get("FITC+PE+APC+")?.count ?? 1)) *
    ((byName.get("FITC+PE+APC+")?.count ?? 0) / (byName.get("FITC+PE+")?.count ?? 1)) *
    ((byName.get("FITC+PE+")?.count ?? 0) / (byName.get("FITC+")?.count ?? 1)) *
    ((byName.get("FITC+")?.count ?? 0) / 2000);
  check("%Total chain QUAD = 0.075", near(chain, 0.075, 1e-12), `${chain}`);
  check("QUAD %Grandparent = 30 (150/500)", near(byName.get("QUAD+")?.pctGrandparent ?? -1, 30, 1e-9));
  // Exported table cells by header name.
  const table = buildPopulationStatsTable(stats, PARAMS);
  const pctTotalCol = table.columns.indexOf("% Total");
  const pctParentCol = table.columns.indexOf("% Parent");
  const eventsCol = table.columns.indexOf("Events");
  const quadRow = table.rows.find((r) => r[0] === "QUAD+");
  const deep7Row = table.rows.find((r) => r[0] === "DEEP7");
  check("export QUAD %Total cell = 7.5", quadRow?.[pctTotalCol] === "7.5", quadRow?.[pctTotalCol] ?? "missing");
  check("export QUAD %Parent cell = 50", quadRow?.[pctParentCol] === "50", quadRow?.[pctParentCol] ?? "missing");
  check("export DEEP7 %Total cell = 7.5", deep7Row?.[pctTotalCol] === "7.5", deep7Row?.[pctTotalCol] ?? "missing");
  check("export DEEP7 Events cell = 150", deep7Row?.[eventsCol] === "150", deep7Row?.[eventsCol] ?? "missing");
});

Promise.all(runs).then(() => {
  console.log(`plane25/e: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
});
