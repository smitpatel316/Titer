/// <reference types="node" />
// Lane E pins, Round 24 (FlowJo comp E2E extension, comp3).
// Run: node --import tsx tests/plane24/e.ts
//
// Base origin/main 28e12d3c (2.7.2). Landed #325
// (tests/ui/headless-flow-comp.spec.ts) is on this base; #333
// (comp2 spec + mock precedence fix) is FROZEN and untouched here —
// this lane adds NEW files only (headless-flow-comp3.spec.ts below,
// this pin file) plus the production Rust fix the pins name.
//
// Sample hunt verdict (Round 24): NO usable clearly-public real
// compensation sample exists offline in-repo. Evidence: the 17
// committed FCS fixtures under tests/testdata/fcs/ are hand-built
// synthetics (src-tauri/src/flow.rs: "no public file found; synthetic
// fixture", "No real public FCS 3.2 file was found"); the shared
// public corpus `corpus()` looks for lives outside the repo
// ($HOME/workspace/.helix-flowjo/corpus/) and is absent on this
// machine; docs carry no sample-file download link. Per the lane
// brief (no dubious-provenance downloads), all Round-24 data is
// runtime-generated from a seeded PRNG — shapes are new vs #325/#333
// (triple-positive cluster, 5-level hierarchy), values never taken
// from any external file.
//
// Production spillover truth (flow-fcs 0.6.0 exact-key lookup via
// src-tauri/src/flow.rs normalise_pairs staging): a LONE case/space
// variant ($spillover, $Spill, " $SPILLOVER ", $comp) was NOT
// canonicalised — only $Pn* variants and bare SPILL were — so the
// crate reported spillover absent: a silent no-compensation import,
// inconsistent with Bug #124 case-insensitive keyword handling
// everywhere else. The FIX below canonicalises lone spillover
// variants to the exact $SPILLOVER/$SPILL/$COMP spellings (mirroring
// the $Pn* rule, exact twins still win by the sweep-118 drop).
// The headless MOCK once uppercased every TEXT key, so it recognised
// lowercase-$ spellings the pre-fix production reader missed — a
// mock/production divergence DOCUMENTED here and in the spec, never
// asserted as production truth in the E2E. Sweep 136: the mock now mirrors production
// lookup tiers (trim + exact-wins) and comp3 (a) asserts the
// lowercase-$/padded outcomes; the divergence is closed.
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
const quantileOf = (v: number[], p: number) => quantileType6([...v].sort((a, b) => a - b), p);
const medianOf = (v: number[]) => quantileOf(v, 0.5);
const meanOf = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

// --- CONTROL: src compensation vs Cramer oracle (base + head) ----------
// Triple-positive row included (the Round-24 shape #325/#333 lack).
run("oracle-examples", () => {
  const cases: [number[], number[]][] = [
    [
      [10009, 1603, 310],
      [10000, 100, 100],
    ],
    [
      // True (10000, 8000, 12000) spilled by hand: obs = true x SPILL.
      [10000 * 1 + 8000 * 0.08 + 12000 * 0.01, 10000 * 0.15 + 8000 * 1 + 12000 * 0.03, 10000 * 0.02 + 8000 * 0.1 + 12000 * 1],
      [10000, 8000, 12000],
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

// --- CONTROL: keyword VALUE parser case behaviour (base + head) --------
// Value-level case is preserved verbatim (fluor name "fitc-a" stays
// lowercase); only the KEYWORD folds, in the Rust reader. Field
// whitespace is trimmed per cell.
run("keyword-parser-case", () => {
  const padded = parseSpilloverKeyword(" 1 , fitc-a , 1.5 ");
  check("parser: padded fields trimmed, fluor case preserved", padded.fluorochromes[0] === "fitc-a" && padded.matrix[0][0] === 1.5, JSON.stringify(padded));
  const lower = parseSpilloverKeyword("2,fitc-a,pe-a,1,0,0,1");
  check("parser: lowercase fluor names preserved", JSON.stringify(lower.fluorochromes) === JSON.stringify(["fitc-a", "pe-a"]));
  let msg = "";
  try {
    parseSpilloverKeyword("1.0,FITC-A,1");
  } catch (e) {
    msg = e instanceof Error ? e.message : String(e);
  }
  check("parser refuses fractional size by name", msg.includes("must start with its size"), msg);
});

// --- CONTROL: 5-level hierarchy + boolean-at-depth + empty pop (base+head)
// Deterministic true rows (cycled factors), spilled by hand here,
// compensated/gated/stat-ed by src against the independent oracle.
// Tree: All -> FITC+ -> FITC+PE+ -> FITC+PE+APC+ -> +AND (5 levels),
// boolean NOT/AND/OR under non-root parents, an EMPTY boolean child
// at depth, and root booleans referencing the deep triple-positive.
run("deep-hierarchy-stats", () => {
  const pops: [number, [number, number, number]][] = [
    [700, [100, 100, 100]],
    [500, [10000, 100, 100]],
    [300, [100, 8000, 100]],
    [100, [100, 100, 12000]],
    [200, [10000, 8000, 100]],
    [200, [10000, 8000, 12000]],
  ];
  const factors = [0.9, 1.0, 1.1, 0.95, 1.05];
  const obsCols: Float32Array[] = PARAMS.map(() => new Float32Array(2000));
  const oracleComp: number[][] = [];
  let idx = 0;
  for (const [count, medians] of pops) {
    for (let k = 0; k < count; k++, idx++) {
      const truth = medians.map((m) => m * factors[idx % factors.length]);
      const obs = [0, 1, 2].map((i) => truth.reduce((s, t, j) => s + t * SPILL[j][i], 0));
      oracleComp.push(oracleCompensated(obs.map((v) => Math.fround(v))));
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
    { id: "tp", name: "FITC+PE+APC+", parentId: "dp", predicate: { kind: "range", param: "APC-A", min: 1000 } },
    {
      id: "tp-and",
      name: "FITC+PE+APC+AND",
      parentId: "tp",
      predicate: { kind: "boolean", op: "and", populationIds: ["fitc", "apc"] },
    },
    {
      id: "tp-notpe",
      name: "TP-NOT-PE",
      parentId: "tp",
      predicate: { kind: "boolean", op: "not", populationIds: ["pe"] },
    },
    { id: "dp-apcneg", name: "FITC+PE+APC-", parentId: "dp", predicate: { kind: "range", param: "APC-A", max: 1000 } },
    {
      id: "dp-notapc",
      name: "DP-NOT-APC",
      parentId: "dp",
      predicate: { kind: "boolean", op: "not", populationIds: ["apc"] },
    },
    { id: "fitc-only", name: "FITC-only", parentId: "fitc", predicate: { kind: "range", param: "PE-A", max: 1000 } },
    {
      id: "fitc-notpe",
      name: "FITC-NOTPE",
      parentId: "fitc",
      predicate: { kind: "boolean", op: "not", populationIds: ["pe"] },
    },
    {
      id: "anyfluoro",
      name: "ANYFLUOR",
      parentId: "all",
      predicate: { kind: "boolean", op: "or", populationIds: ["pe", "apc"] },
    },
    {
      id: "tporapc",
      name: "TPORAPC",
      parentId: "all",
      predicate: { kind: "boolean", op: "or", populationIds: ["tp", "apc"] },
    },
    {
      id: "dp-bool",
      name: "DP-BOOL",
      parentId: "all",
      predicate: { kind: "boolean", op: "and", populationIds: ["fitc", "pe"] },
    },
  ];
  const indices = resolvePopulationIndices(compCols, PARAMS, hierarchy);
  const stats = computePopulationStats(compCols, PARAMS, hierarchy, indices);
  const byName = Object.fromEntries(stats.map((s) => [s.name, s]));
  const want: Record<string, [number, number, number, number]> = {
    "All events": [2000, 100, 100, 100],
    "FITC+": [900, 45, 45, 45],
    "PE+": [700, 35, 35, 35],
    "APC+": [300, 15, 15, 15],
    "FITC+PE+": [400, 44.44444444444444, 20, 20],
    "FITC+PE+APC+": [200, 50, 22.22222222222222, 10],
    "FITC+PE+APC+AND": [200, 100, 50, 10],
    "TP-NOT-PE": [0, 0, 0, 0],
    "FITC+PE+APC-": [200, 50, 22.22222222222222, 10],
    "DP-NOT-APC": [200, 50, 22.22222222222222, 10],
    "FITC-only": [500, 55.55555555555556, 25, 25],
    "FITC-NOTPE": [500, 55.55555555555556, 25, 25],
    ANYFLUOR: [800, 40, 40, 40],
    TPORAPC: [300, 15, 15, 15],
    "DP-BOOL": [400, 20, 20, 20],
  };
  for (const [name, [count, pp, pg, pt]] of Object.entries(want)) {
    const s = byName[name];
    check(
      `deep ${name}: count/pcts exact`,
      s.count === count && near(s.pctParent, pp, 1e-9) && near(s.pctGrandparent, pg, 1e-9) && near(s.pctTotal, pt, 1e-9),
      `got ${s.count}/${s.pctParent}/${s.pctGrandparent}/${s.pctTotal}`,
    );
  }
  check(
    "deep partition: FITC-only + DP = FITC+ (900)",
    byName["FITC-only"].count + byName["FITC+PE+"].count === byName["FITC+"].count,
  );
  check(
    "deep partition: TP + DP-APC- = DP (400)",
    byName["FITC+PE+APC+"].count + byName["FITC+PE+APC-"].count === byName["FITC+PE+"].count,
  );
  check(
    "deep boolean twins equal their range twins",
    byName["DP-NOT-APC"].count === byName["FITC+PE+APC-"].count &&
      byName["FITC-NOTPE"].count === byName["FITC-only"].count &&
      byName["DP-BOOL"].count === byName["FITC+PE+"].count,
  );
  // Percent-of-parent chain (sweep 136): the product of the
  // returned %Parent values must reconstruct the returned %Total —
  // the old count-ratio form was an algebra identity on counts
  // already asserted exactly above.
  const chainProduct =
    (byName["FITC+PE+APC+"].pctParent / 100) *
    (byName["FITC+PE+"].pctParent / 100) *
    (byName["FITC+"].pctParent / 100);
  check(
    "deep chain: %Parent product == TP %Total (1/10)",
    near(chainProduct, byName["FITC+PE+APC+"].pctTotal / 100, 1e-12) && near(chainProduct, 0.1, 1e-12),
    `chain=${chainProduct}`,
  );
  // Oracle stats for the triple-positive APC-A column (median/p25/p75/mean).
  const tpApcVals = oracleComp.filter((r) => r[0] >= 1000 && r[1] >= 1000 && r[2] >= 1000).map((r) => r[2]);
  const tpApc = byName["FITC+PE+APC+"].params.find((p) => p.param === "APC-A")!;
  check("oracle TP APC-A count 200", tpApcVals.length === 200 && tpApc.count === 200, `oracle=${tpApcVals.length} src=${tpApc.count}`);
  check("oracle TP APC-A median vs src", near(tpApc.median ?? NaN, medianOf(tpApcVals), 0.02 + 1e-4 * Math.abs(medianOf(tpApcVals))), `got ${tpApc.median} want ${medianOf(tpApcVals)}`);
  check("oracle TP APC-A p25 vs src", near(tpApc.p25 ?? NaN, quantileOf(tpApcVals, 0.25), 0.02 + 1e-4 * Math.abs(quantileOf(tpApcVals, 0.25))), `got ${tpApc.p25} want ${quantileOf(tpApcVals, 0.25)}`);
  check("oracle TP APC-A p75 vs src", near(tpApc.p75 ?? NaN, quantileOf(tpApcVals, 0.75), 0.02 + 1e-4 * Math.abs(quantileOf(tpApcVals, 0.75))), `got ${tpApc.p75} want ${quantileOf(tpApcVals, 0.75)}`);
  check("oracle TP APC-A mean vs src", near(tpApc.mean ?? NaN, meanOf(tpApcVals), 0.02 + 1e-4 * Math.abs(meanOf(tpApcVals))), `got ${tpApc.mean} want ${meanOf(tpApcVals)}`);
  // Exported table: deep frequencies (6-sig-fig strings), TP APC-A
  // median cell found by HEADER name, empty-population nulls.
  const table = buildPopulationStatsTable(stats, PARAMS);
  const apcMedianCol = table.columns.indexOf("APC-A median");
  const tpRow = table.rows.find((r) => r[0] === "FITC+PE+APC+")!;
  check(
    "export TP head row numeric",
    near(Number(tpRow[1]), 50, 1e-9) && near(Number(tpRow[2]), 22.2222, 5e-4) && near(Number(tpRow[3]), 10, 1e-9) && tpRow[4] === "200",
    JSON.stringify(tpRow.slice(0, 5)),
  );
  check(
    "export TP APC-A median cell vs oracle",
    apcMedianCol > 0 && near(Number(tpRow[apcMedianCol]), medianOf(tpApcVals), 0.02 + 1e-3 * Math.abs(medianOf(tpApcVals))),
    `cell ${tpRow[apcMedianCol]} col ${apcMedianCol} want ${medianOf(tpApcVals)}`,
  );
  const emptyRow = table.rows.find((r) => r[0] === "TP-NOT-PE")!;
  check(
    "export empty TP-NOT-PE row: zeros + null median cell",
    emptyRow[1] === "0" && emptyRow[2] === "0" && emptyRow[3] === "0" && emptyRow[4] === "0" && emptyRow[apcMedianCol] === null,
    JSON.stringify(emptyRow.slice(0, 5)),
  );
});

// --- FIX pins: Rust spillover canonicalisation + comp3 spec (FAIL base) -
run("lane-e-comp3", () => {
  const rust = read("../../src-tauri/src/flow.rs");
  check(
    "FIX: Rust canonicalises lone spillover variants (canonical_spill_key + recorded note)",
    rust.includes("fn canonical_spill_key") && rust.includes("spillover keyword spelling"),
    "flow.rs lacks canonical_spill_key",
  );
  check(
    "FIX: Rust unit pin spillover_case_variants_canonicalised present",
    rust.includes("fn spillover_case_variants_canonicalised"),
  );
  check("FIX: headless-flow-comp3.spec.ts exists", exists("../ui/headless-flow-comp3.spec.ts"));
  if (exists("../ui/headless-flow-comp3.spec.ts")) {
    const spec = read("../ui/headless-flow-comp3.spec.ts");
    check(
      "FIX: (a) bare spill case variants cased (spill/Spill/sPiLl found)",
      spec.includes('["spill", spill]') && spec.includes('["Spill", spill]') && spec.includes('["sPiLl", spill]'),
    );
    check(
      "FIX: (a) precedence is order-independent (p-comp-first) + barelower beats $COMP",
      spec.includes("p-comp-first") && spec.includes("p-barelower-comp"),
    );
    check(
      "FIX: (a) unsupported neighbours cased ($SPILLOVERS, SPILLS, $SPILLX)",
      spec.includes("$SPILLOVERS") && spec.includes('["SPILLS", spill]') && spec.includes("$SPILLX"),
    );
    check(
      "FIX: (b) 5-level hierarchy + boolean-at-depth + empty pop cased",
      spec.includes("FITC+PE+APC+AND") && spec.includes("TP-NOT-PE") && spec.includes("DP-NOT-APC") && spec.includes("TPORAPC"),
    );
    check(
      "FIX: (c) chain oracle + exported-cell checks cased",
      spec.includes("chainProduct") && spec.includes("quantileOf") && spec.includes("APC-A median"),
    );
    check(
      "FIX: runtime-generated data only (seeded PRNG, no blob read)",
      spec.includes("mulberry32(20261224)") && !spec.includes("readFileSync"),
    );
  }
  const runner = read("../../scripts/run-headless-e2e.mjs");
  // Sweep 136: parse the batch ARRAY (a substring a comment would
  // satisfy pinned comp3 only; comp/comp2 had no wiring pin at all
  // and could leave the default batch unnoticed).
  const batchMatch = /const batch = \[([^\]]*)\]/.exec(runner);
  // Strip comments inside the array first: a quoted spec named only in
  // a comment is not wired. (comp4's batch inclusion is pinned by the
  // sweep137 ui/test-infra lanes; this lane pins comp–comp3.)
  const batchBody = (batchMatch?.[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const batch = [...batchBody.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  check(
    "FIX: headless runner executes the batch array",
    /\[\.\.\.batch, \.\.\.passthrough\]/.test(runner),
    "specs must spread batch, not merely define it",
  );
  for (const spec of [
    "tests/ui/headless-flow-comp.spec.ts",
    "tests/ui/headless-flow-comp2.spec.ts",
    "tests/ui/headless-flow-comp3.spec.ts",
  ]) {
    check(`FIX: headless batch wires ${spec}`, batch.includes(spec), `batch=${batch.join(",")}`);
  }
});

// --- Sweep 136: mock mirrors production lookup tiers ----------------
// The mock trims + case-folds TEXT keys with exact-spelling-wins
// tiers (production `lookup`), so padded/lowercase-$ spillover
// spellings and exact-then-variant duplicates agree mock-side; the
// comp3 (a) cases assert the outcomes. This pin records the
// mechanism so a revert to the single uppercase pass fails here.
run("mock-lookup-tiers", () => {
  const mock = read("../ui/tauri-internals-mock.ts");
  check(
    "FIX: mock trims TEXT keys and applies exact-wins tiers",
    mock.includes("parts[i].trim().toUpperCase()") && mock.includes("exactTier"),
  );
  check(
    "FIX: mock malformed spillover winner does not fall through",
    mock.includes("spillRaw !== undefined") && mock.includes("values.every(Number.isFinite)"),
  );
});

await Promise.all(runs);
console.log(`\nplane24/e: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
