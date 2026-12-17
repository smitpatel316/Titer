/// <reference types="node" />
// Lane E pins, Round 23 (FlowJo comp E2E extension, comp2).
// Run: node --import tsx tests/plane23/e.ts
//
// Base origin/main e5b6824b (2.7.1). PR #325 (headless-flow-comp.spec.ts)
// is OPEN against main and merged only into staging/2.7.2 at this base,
// so this lane adds a NEW spec (tests/ui/headless-flow-comp2.spec.ts)
// instead of editing #325's file, plus the mock-bridge fix below.
// Production spillover spellings (flow-fcs crate get_spillover_matrix,
// exact keys, preference $SPILLOVER > $SPILL > $COMP; Rust
// normalise_pairs renames bare SPILL -> $SPILL, dropping it beside a
// $SPILL/$SPILLOVER): the headless mock parser previously read only
// $SPILLOVER and bare SPILL, so $SPILL/$COMP files imported headlessly
// with spillover=null — a silent mock/production divergence the FIX
// pins below name. CONTROL pins pass on base and head alike.
import { ok } from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { compensateColumns, parseSpilloverKeyword } from "../../src/flow/compensation";
import { buildPopulationStatsTable, computePopulationStats, resolvePopulationIndices } from "../../src/flow/stats";
import type { FlowPopulationRef } from "../../src/flow/sample";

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
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const exists = (rel: string) => existsSync(new URL(rel, import.meta.url));

const FLUORS = ["FITC-A", "PE-A", "APC-A"];
const PARAMS = ["FSC-A", "SSC-A", ...FLUORS];
const SPILL = [
  [1.0, 0.15, 0.02],
  [0.08, 1.0, 0.1],
  [0.01, 0.03, 1.0],
];

/** Independent oracle: det/adjugate (Cramer) inverse — never the
 *  app's Gauss-Jordan invertMatrix. det(SPILL) = 0.984998 exactly. */
function oracleInverse(m: number[][]): number[][] {
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  const inv: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const rows = [0, 1, 2].filter((r) => r !== j);
      const cols = [0, 1, 2].filter((c) => c !== i);
      const minor = m[rows[0]][cols[0]] * m[rows[1]][cols[1]] - m[rows[0]][cols[1]] * m[rows[1]][cols[0]];
      inv[i][j] = (((i + j) % 2 === 0 ? 1 : -1) * minor) / d;
    }
  }
  return inv;
}
const oracleCompensated = (obs: number[]) => {
  const inv = oracleInverse(SPILL);
  return [0, 1, 2].map((i) => obs.reduce((s, v, j) => s + v * inv[j][i], 0));
};
function quantileType6(sorted: number[], p: number): number {
  const n = sorted.length;
  const h = (n + 1) * p;
  if (h <= 1) return sorted[0];
  if (h >= n) return sorted[n - 1];
  const lo = Math.floor(h);
  const frac = h - lo;
  return sorted[lo - 1] * (1 - frac) + sorted[lo] * frac;
}
const medianOf = (v: number[]) => quantileType6([...v].sort((a, b) => a - b), 0.5);
const meanOf = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

// --- CONTROL: src compensation vs Cramer oracle (base + head) ----------
run("oracle-examples", () => {
  const inv = oracleInverse(SPILL);
  check("oracle: inv00 = 1.0121847963143071 (det 0.984998)", near(inv[0][0], 1.0121847963143071, 1e-15), `inv00=${inv[0][0]}`);
  const cases: [number[], number[]][] = [
    [
      [10009, 1603, 310],
      [10000, 100, 100],
    ],
    [
      [100, 200, 300],
      [82.86311241241097, 179.15772417812016, 280.4269653339398],
    ],
  ];
  const cols = PARAMS.map((name) => {
    if (name === "FSC-A") return Float32Array.from(cases.map((_, r) => 50000 + r));
    if (name === "SSC-A") return Float32Array.from(cases.map((_, r) => 20000 + r));
    const fi = FLUORS.indexOf(name);
    return Float32Array.from(cases.map(([obs]) => obs[fi]));
  });
  const out = compensateColumns(cols, PARAMS, FLUORS, SPILL);
  cases.forEach(([, want], r) => {
    want.forEach((w, i) => {
      check(`src compensateColumns row ${r} fluor ${i} vs oracle`, near(out[2 + i][r], w, 1e-3), `got ${out[2 + i][r]} want ${w}`);
    });
  });
});

// --- CONTROL: keyword value parser, named refusals (base + head) -------
// parseSpilloverKeyword is value-level: the $SPILLOVER/$SPILL/$COMP
// keywords all carry this flat shape; malformed values throw by name.
run("keyword-parser", () => {
  const good = "3,FITC-A,PE-A,APC-A,1,0.15,0.02,0.08,1,0.1,0.01,0.03,1";
  const parsed = parseSpilloverKeyword(good);
  check("parser: fluorochromes", JSON.stringify(parsed.fluorochromes) === JSON.stringify(FLUORS));
  check("parser: matrix rows", JSON.stringify(parsed.matrix) === JSON.stringify(SPILL));
  const refusals: [string, string][] = [
    ["x,FITC-A,1", "must start with its size"],
    ["2,FITC-A,PE-A,1,0,0", "must hold 7 comma-separated fields"],
    ["2,FITC-A,FITC-A,1,0,0,1", "must not repeat a fluorochrome"],
    ["2,FITC-A,PE-A,1,,0,1", "must not hold a blank value"],
    ["2,FITC-A,PE-A,1,NaN,0,1", "only finite numbers"],
    ["0", "must start with its size"],
  ];
  for (const [value, needle] of refusals) {
    let msg = "";
    try {
      parseSpilloverKeyword(value);
    } catch (e) {
      msg = e instanceof Error ? e.message : String(e);
    }
    check(`parser refuses “${value.slice(0, 28)}” by name`, msg.includes(needle), msg);
  }
});

// --- CONTROL: nested hierarchy + exported stats vs oracle (base+head) --
// Deterministic true rows (cycled factors), spilled by hand here,
// compensated by src, gated/stats-ed by src against the test oracle.
run("hierarchy-stats", () => {
  const pops: [number, [number, number, number]][] = [
    [800, [100, 100, 100]],
    [600, [10000, 100, 100]],
    [300, [100, 8000, 100]],
    [100, [100, 100, 12000]],
    [200, [10000, 8000, 100]],
  ];
  const factors = [0.9, 1.0, 1.1, 0.95, 1.05];
  const obsCols: Float32Array[] = PARAMS.map(() => new Float32Array(2000));
  const oracleComp: number[][] = [];
  let idx = 0;
  for (const [count, medians] of pops) {
    for (let k = 0; k < count; k++, idx++) {
      const f = factors[idx % factors.length];
      const truth = medians.map((m) => m * f);
      const obs = [0, 1, 2].map((i) => truth.reduce((s, t, j) => s + t * SPILL[j][i], 0));
      const obsF32 = obs.map((v) => Math.fround(v));
      oracleComp.push(oracleCompensated(obsF32));
      obsCols[0][idx] = 50000 + idx;
      obsCols[1][idx] = 20000 + idx;
      obsCols[2][idx] = obs[0];
      obsCols[3][idx] = obs[1];
      obsCols[4][idx] = obs[2];
    }
  }
  const compCols = compensateColumns(obsCols, PARAMS, FLUORS, SPILL);
  const hierarchy: FlowPopulationRef[] = [
    { id: "all", name: "All events", parentId: null },
    { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
    { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
    { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
    { id: "dp", name: "FITC+PE+", parentId: "fitc", predicate: { kind: "range", param: "PE-A", min: 1000 } },
    { id: "dp-apcneg", name: "FITC+PE+APC-", parentId: "dp", predicate: { kind: "range", param: "APC-A", max: 1000 } },
    { id: "fitc-only", name: "FITC-only", parentId: "fitc", predicate: { kind: "range", param: "PE-A", max: 1000 } },
    {
      id: "fitc-not-pe",
      name: "FITC+NOT-PE+",
      parentId: "all",
      predicate: { kind: "boolean", op: "not", populationIds: ["pe"] },
    },
  ];
  const indices = resolvePopulationIndices(compCols, PARAMS, hierarchy);
  const stats = computePopulationStats(compCols, PARAMS, hierarchy, indices);
  const byName = Object.fromEntries(stats.map((s) => [s.name, s]));
  const want: Record<string, [number, number, number, number]> = {
    "All events": [2000, 100, 100, 100],
    "FITC+": [800, 40, 40, 40],
    "PE+": [500, 25, 25, 25],
    "APC+": [100, 5, 5, 5],
    "FITC+PE+": [200, 25, 10, 10],
    "FITC+PE+APC-": [200, 100, 25, 10],
    "FITC-only": [600, 75, 30, 30],
    "FITC+NOT-PE+": [1500, 75, 75, 75],
  };
  for (const [name, [count, pp, pg, pt]] of Object.entries(want)) {
    const s = byName[name];
    check(
      `hierarchy ${name}: count/pcts exact`,
      s.count === count && near(s.pctParent, pp, 1e-9) && near(s.pctGrandparent, pg, 1e-9) && near(s.pctTotal, pt, 1e-9),
      `got ${s.count}/${s.pctParent}/${s.pctGrandparent}/${s.pctTotal}`,
    );
  }
  check(
    "hierarchy partition: FITC-only + DP = FITC+",
    byName["FITC-only"].count + byName["FITC+PE+"].count === byName["FITC+"].count,
  );
  // Oracle stats for the DP population's FITC-A column.
  const dpVals = oracleComp.filter((r) => r[0] >= 1000 && r[1] >= 1000).map((r) => r[0]);
  const dpFitc = byName["FITC+PE+"].params.find((p) => p.param === "FITC-A")!;
  check("oracle DP FITC-A count 200", dpVals.length === 200 && dpFitc.count === 200);
  check(
    "oracle DP FITC-A median vs src",
    near(dpFitc.median ?? NaN, medianOf(dpVals), 0.02 + 1e-4 * Math.abs(medianOf(dpVals))),
    `got ${dpFitc.median} want ${medianOf(dpVals)}`,
  );
  check(
    "oracle DP FITC-A mean vs src",
    near(dpFitc.mean ?? NaN, meanOf(dpVals), 0.02 + 1e-4 * Math.abs(meanOf(dpVals))),
    `got ${dpFitc.mean} want ${meanOf(dpVals)}`,
  );
  // Exported table: head rows verbatim + FITC-A median cell (col 31).
  const table = buildPopulationStatsTable(stats, PARAMS);
  const dpRow = table.rows.find((r) => r[0] === "FITC+PE+")!;
  check(
    "export DP head row",
    JSON.stringify(dpRow.slice(0, 5)) === JSON.stringify(["FITC+PE+", "25", "10", "10", "200"]),
    JSON.stringify(dpRow.slice(0, 5)),
  );
  check(
    "export DP FITC-A median cell vs oracle",
    near(Number(dpRow[31]), medianOf(dpVals), 0.02 + 1e-3 * Math.abs(medianOf(dpVals))),
    `cell ${dpRow[31]} want ${medianOf(dpVals)}`,
  );
});

// --- FIX pins: comp2 spec + mock spillover spellings (FAIL base) -------
run("lane-e-comp2", () => {
  check("FIX: headless-flow-comp2.spec.ts exists", exists("../ui/headless-flow-comp2.spec.ts"));
  if (exists("../ui/headless-flow-comp2.spec.ts")) {
    const spec = read("../ui/headless-flow-comp2.spec.ts");
    check(
      "FIX: (a) accepted spellings $SPILLOVER/$SPILL/$COMP/bare SPILL cased",
      spec.includes('["$SPILLOVER", spill]') &&
        spec.includes('["$SPILL", spill]') &&
        spec.includes('["$COMP", spill]') &&
        spec.includes('["SPILL", spill]'),
    );
    check(
      "FIX: (a) precedence cases cased (loser carries IDENTITY)",
      spec.includes("p-over-spill") && spec.includes("p-spill-comp") && spec.includes("p-bare-comp") && spec.includes("p-over-bare"),
    );
    check(
      "FIX: (a) unsupported spellings cased ($SPILLOVERX, bare COMP, $COMPENSATION, none)",
      spec.includes("$SPILLOVERX") && spec.includes('["COMP", spill]') && spec.includes("$COMPENSATION") && spec.includes("u-none"),
    );
    check(
      "FIX: (b) 3-level hierarchy + boolean NOT cased",
      spec.includes("FITC+PE+APC-") && spec.includes("FITC-only") && spec.includes('"boolean", op: "not"') && spec.includes("resolvePopulationIndices"),
    );
    check(
      "FIX: (c) stats export oracle-checked (medianOf/meanOf, table cell)",
      spec.includes("medianOf") && spec.includes("meanOf") && spec.includes("dpFitcMedianCell") && spec.includes("buildPopulationStatsTable"),
    );
    check(
      "FIX: runtime-generated data only (seeded PRNG, no blob read)",
      spec.includes("mulberry32(20261223)") && !spec.includes("fortessa-mock-comp.fcs") && !spec.includes("readFileSync"),
    );
  }
  // Mock bridge must mirror production precedence incl. $SPILL/$COMP.
  const mock = read("../ui/tauri-internals-mock.ts");
  const spillLine = mock.split("\n").find((l) => l.includes("const spillRaw")) ?? "";
  const order = ['"$SPILLOVER"', '"$SPILL"', '"SPILL"', '"$COMP"'].map((s) => spillLine.indexOf(s));
  check(
    "FIX: mock spillover lookup = $SPILLOVER > $SPILL > bare SPILL > $COMP",
    order.every((v) => v >= 0) && order[0] < order[1] && order[1] < order[2] && order[2] < order[3],
    spillLine.trim(),
  );
});

await Promise.all(runs);
console.log(`\nplane23/e: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

