// Round 23 Lane E: FlowJo compensation E2E extension (comp2).
// Builds on the landed headless-flow.spec.ts (mock-Fortessa blob) and
// PR #325's headless-flow-comp.spec.ts (runtime FCS + Cramer oracle,
// still open against main at base e5b6824b; this file is intentionally
// separate so the two never edit-collide, and its batch wiring in
// scripts/run-headless-e2e.mjs is left for Atlas alongside #325's).
//
// This spec adds the three real-world shapes #325 does not cover:
//   (a) Spillover label variants — every keyword spelling the reader
//       accepts ($SPILLOVER, $SPILL, $COMP, bare SPILL normalised by
//       the Rust reader), their precedence when several are present,
//       and unsupported spellings ($SPILLOVERX, bare COMP,
//       $COMPENSATION, none) which must report no spillover at all.
//       Lowercase variants are pinned in comp3 (a), not here:
//       production canonicalises lone case/space variants to the
//       exact spelling (Round 24) and the mock mirrors production
//       lookup tiers (sweep 136), so both find them.
//   (b) Gating hierarchy depth — a 3-level nested tree (All -> FITC+
//       -> FITC+PE+ -> +APC-) plus sibling exclusions (FITC-only and
//       a boolean NOT gate) whose counts/percentages must propagate
//       the parent intersection into stats and the plot.
//   (c) Stats export — the exported population-stats table values
//       (frequencies + per-parameter medians) checked against an
//       independent oracle computed in this test (Cramer inverse +
//       own gate/quantile code, never the app's invert/stats paths).
//
// Ground truth by construction: observed = true x SPILL (rows = source
// fluorochrome, cols = detector), so compensation must recover
// true = observed x SPILL^-1. Populations (true medians FITC/PE/APC):
// 800 DN (100s), 600 FITC-only, 300 PE-only, 100 APC-only, 200 FITC+PE+
// double-positive — clusters sit >9 sigma from every gate threshold,
// so every count below is exact, not approximate.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const PARAMS = ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"];
const FLUORS = ["FITC-A", "PE-A", "APC-A"];
const SPILL = [
  [1.0, 0.15, 0.02],
  [0.08, 1.0, 0.1],
  [0.01, 0.03, 1.0],
];
const IDENTITY = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const POPULATIONS: [number, [number, number, number]][] = [
  [800, [100, 100, 100]],
  [600, [10000, 100, 100]],
  [300, [100, 8000, 100]],
  [100, [100, 100, 12000]],
  [200, [10000, 8000, 100]],
];
const TOTAL = POPULATIONS.reduce((s, [c]) => s + c, 0); // 2000

/** Deterministic PRNG (mulberry32) + Box-Muller gaussians. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const spillValue = (m: number[][]) => "3," + FLUORS.join(",") + "," + m.flat().join(",");

/** Build the synthetic FCS in memory. `spillKeywords` are extra TEXT
 *  entries carrying a spillover matrix under whatever spelling the
 *  case under test uses. Returns the bytes plus the Float32-rounded
 *  observed fluor rows and true rows the app will read / generated. */
function generateFcs(spillKeywords: [string, string][]): {
  bytes: number[];
  observedF32: number[][];
  trueFluor: number[][];
} {
  const rand = mulberry32(20261223);
  let spare: number | null = null;
  const gauss = () => {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = rand() * 2 - 1;
      v = rand() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const mul = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * mul;
    return u * mul;
  };
  const events: number[][] = [];
  const trueFluor: number[][] = [];
  for (const [count, medians] of POPULATIONS) {
    for (let k = 0; k < count; k++) {
      const trueVals = medians.map((m) => m * Math.exp(0.25 * gauss()));
      const observed = [0, 1, 2].map((i) => trueVals.reduce((sum, t, j) => sum + t * SPILL[j][i], 0));
      const fsc = 50000 * Math.exp(0.25 * gauss());
      const ssc = 20000 * Math.exp(0.3 * gauss());
      events.push([fsc, ssc, ...observed]);
      trueFluor.push(trueVals);
    }
  }
  const data = new ArrayBuffer(events.length * 5 * 4);
  const view = new DataView(data);
  events.forEach((e, idx) => {
    e.forEach((v, p) => view.setFloat32((idx * 5 + p) * 4, v, true));
  });
  // The Float32-rounded observed fluor rows, exactly as stored/read.
  const observedF32 = events.map((_, idx) =>
    [2, 3, 4].map((p) => view.getFloat32((idx * 5 + p) * 4, true)),
  );
  const keywords: [string, string][] = [
    ["$BEGINANALYSIS", "0"],
    ["$ENDANALYSIS", "0"],
    ["$BYTEORD", "1,2,3,4"],
    ["$DATATYPE", "F"],
    ["$MODE", "L"],
    ["$PAR", String(PARAMS.length)],
    ["$TOT", String(events.length)],
    ["$CYT", "BD LSRFortessa (mock) gen2"],
    ["$FIL", "runtime-gen-comp2.fcs"],
    ...spillKeywords,
  ];
  PARAMS.forEach((name, i) => {
    keywords.push([`$P${i + 1}N`, name], [`$P${i + 1}B`, "32"], [`$P${i + 1}R`, "262144"]);
  });
  const buildText = (beginData: number, endData: number) => {
    const kw: [string, string][] = [["$BEGINDATA", String(beginData)], ["$ENDDATA", String(endData)], ...keywords];
    return "/" + kw.map(([k, v]) => `${k}/${v}`).join("/") + "/";
  };
  const headerLen = 58;
  let text = buildText(0, 0);
  for (let iter = 0; iter < 4; iter++) {
    const begin = headerLen + text.length;
    const next = buildText(begin, begin + data.byteLength - 1);
    const stable = next.length === text.length;
    text = next;
    if (stable) break;
  }
  const begin = headerLen + text.length;
  const header = `FCS3.1    ${String(headerLen).padStart(8)}${String(begin - 1).padStart(8)}${String(begin).padStart(8)}${String(begin + data.byteLength - 1).padStart(8)}       0       0`;
  if (header.length !== headerLen) throw new Error(`header length ${header.length} != ${headerLen}`);
  const textBytes = new TextEncoder().encode(text);
  const out = new Uint8Array(headerLen + textBytes.length + data.byteLength);
  out.set(new TextEncoder().encode(header), 0);
  out.set(textBytes, headerLen);
  out.set(new Uint8Array(data), begin);
  return { bytes: Array.from(out), observedF32, trueFluor };
}

/** Independent oracle inverse via det/adjugate (Cramer) — deliberately
 *  NOT the app's Gauss-Jordan invertMatrix, so a transposed or
 *  mis-scaled app inverse cannot agree by construction. */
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

const oracleCompensated = (observedRow: number[]) => {
  const inv = oracleInverse(SPILL);
  return [0, 1, 2].map((i) => observedRow.reduce((s, v, j) => s + v * inv[j][i], 0));
};

/** R type-6 quantile (h = (n+1)p) re-derived here for the stats
 *  oracle — the same definition stats.ts documents, written out in
 *  the test so the export check does not call the code under test. */
function quantileType6(sorted: number[], p: number): number {
  const n = sorted.length;
  const h = (n + 1) * p;
  if (h <= 1) return sorted[0];
  if (h >= n) return sorted[n - 1];
  const lo = Math.floor(h);
  const frac = h - lo;
  return sorted[lo - 1] * (1 - frac) + sorted[lo] * frac;
}
const medianOf = (values: number[]) => quantileType6([...values].sort((a, b) => a - b), 0.5);
const meanOf = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

// The nested gating tree under test (declared in the browser leg
// below, depth 3 + boolean exclusion). Expected counts on the
// compensated data: All 2000, FITC+ 800, PE+ 500, APC+ 100,
// FITC+PE+ 200, FITC+PE+APC- 200, FITC-only 600, FITC+NOT-PE+ 1500.

const SAMPLED = [0, 799, 800, 1399, 1400, 1699, 1700, 1799, 1800, 1999];

test("(a) spillover label variants: accepted spellings, precedence, unsupported refused", async ({ page }) => {
  await openHeadlessApp(page);
  const spill = spillValue(SPILL);
  const identity = spillValue(IDENTITY);
  // [caseId, TEXT entries, expected reported matrix (null = none)]
  const cases: [string, [string, string][], number[][] | null][] = [
    // Accepted spellings (production: crate $SPILLOVER > $SPILL > $COMP
    // exact keys; bare SPILL renamed to $SPILL by the Rust reader).
    ["v-spillover", [["$SPILLOVER", spill]], SPILL],
    ["v-spill", [["$SPILL", spill]], SPILL],
    ["v-comp", [["$COMP", spill]], SPILL],
    ["v-bare-spill", [["SPILL", spill]], SPILL],
    // Precedence: the loser carries IDENTITY so a wrong pick is visible.
    ["p-over-spill", [["$SPILLOVER", spill], ["$SPILL", identity]], SPILL],
    ["p-spill-comp", [["$SPILL", spill], ["$COMP", identity]], SPILL],
    ["p-bare-comp", [["SPILL", spill], ["$COMP", identity]], SPILL],
    ["p-over-bare", [["$SPILLOVER", identity], ["SPILL", spill]], IDENTITY],
    // Unsupported spellings: no spillover reported, nothing applied.
    ["u-spilloverx", [["$SPILLOVERX", spill]], null],
    ["u-bare-comp", [["COMP", spill]], null],
    ["u-compensation", [["$COMPENSATION", spill]], null],
    ["u-none", [], null],
  ];
  const payload = cases.map(([id, kw]) => ({ id, bytes: generateFcs(kw).bytes }));

  const result = await e2e(
    page,
    async (app, arg) => {
      const flow = app.flow;
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const sampled = [0, 799, 800, 1399, 1400, 1699, 1700, 1799, 1800, 1999];
      const out: Record<string, unknown> = {};
      for (const { id, bytes } of arg as { id: string; bytes: number[] }[]) {
        const path = `/mock/home/${id}.fcs`;
        app.mock.setFileBytes(path, bytes);
        const summary = await flow.importFcs(path, id);
        const paramNames = summary.parameters.map((p: { name: string }) => p.name);
        // Compensation is only attempted when a matrix was reported —
        // an unsupported spelling must leave the sample uncompensated.
        let compApplied: boolean | null = null;
        let compFluorRows: number[][] | null = null;
        if (summary.spillover) {
          const columns: Float32Array[] = [];
          for (let i = 0; i < paramNames.length; i++) {
            const col = await invoke("flow_get_column", { sampleId: id, param: paramNames[i] });
            columns[i] = new Float32Array(col);
          }
          flow.loadSample(id, columns, paramNames);
          const comp = flow.applyCompensation(id, {
            fluorochromes: summary.spillover.fluorochromes,
            matrix: summary.spillover.matrix,
            source: "file",
          });
          compApplied = comp.applied;
          const compCols = paramNames.map((n: string) => flow.getColumn(id, n));
          compFluorRows = sampled.map((e) => [compCols[2][e], compCols[3][e], compCols[4][e]]);
        }
        out[id] = {
          eventCount: summary.eventCount,
          spillFluors: summary.spillover?.fluorochromes ?? null,
          spillMatrix: summary.spillover?.matrix ?? null,
          compApplied,
          compFluorRows,
        };
      }
      return out;
    },
    payload,
  );

  // Oracle self-check: S x S^-1 = I to 1e-12.
  const inv = oracleInverse(SPILL);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const v = SPILL[i].reduce((s, x, k) => s + x * inv[k][j], 0);
      expect(Math.abs(v - (i === j ? 1 : 0))).toBeLessThan(1e-12);
    }
  }
  const { observedF32 } = generateFcs([["$SPILLOVER", spillValue(SPILL)]]);
  let maxOracleErr = 0;
  let maxErrByCase = "";
  for (const [id, , wantMatrix] of cases) {
    const got = result[id] as {
      eventCount: number;
      spillFluors: string[] | null;
      spillMatrix: number[][] | null;
      compApplied: boolean | null;
      compFluorRows: number[][] | null;
    };
    expect(got.eventCount, `${id} eventCount`).toBe(TOTAL);
    if (wantMatrix === null) {
      expect(got.spillMatrix, `${id} must report no spillover`).toBeNull();
      expect(got.spillFluors, `${id} must report no fluorochromes`).toBeNull();
      expect(got.compApplied, `${id} must not apply compensation`).toBeNull();
      continue;
    }
    expect(got.spillFluors, `${id} fluorochromes`).toEqual(FLUORS);
    expect(got.spillMatrix, `${id} reported matrix`).toEqual(wantMatrix);
    expect(got.compApplied, `${id} comp applied`).toBe(true);
    const isIdentityCase = id === "p-over-bare";
    got.compFluorRows!.forEach((compRow, r) => {
      const eventIndex = SAMPLED[r];
      const observedRow = observedF32[eventIndex];
      const expected = isIdentityCase ? observedRow : oracleCompensated(observedRow);
      compRow.forEach((gotVal: number, i: number) => {
        const tol = 0.02 + 1e-4 * Math.abs(expected[i]);
        const err = Math.abs(gotVal - expected[i]);
        if (err > maxOracleErr) {
          maxOracleErr = err;
          maxErrByCase = `${id} event ${eventIndex} fluor ${i}`;
        }
        expect(err, `${id} event ${eventIndex} fluor ${i}: got ${gotVal} want ${expected[i]}`).toBeLessThan(tol);
      });
    });
  }
  console.log(`comp2 variants: max|got-oracle|=${maxOracleErr} (${maxErrByCase}) over ${cases.length} cases`);
});

test("(b)+(c) nested hierarchy propagates to stats, plot, Gating-ML and the exported table (oracle-checked)", async ({ page }) => {
  await openHeadlessApp(page);
  const { bytes, observedF32 } = generateFcs([["$SPILLOVER", spillValue(SPILL)]]);

  const result = await e2e(
    page,
    async (app, byteArr) => {
      const flow = app.flow;
      app.mock.setFileBytes("/mock/home/runtime-gen-comp2.fcs", byteArr);
      const summary = await flow.importFcs("/mock/home/runtime-gen-comp2.fcs", "hier-1");
      const ref = flow.buildFlowSampleRef(summary);
      const paramNames = summary.parameters.map((p: { name: string }) => p.name);
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const columns: Float32Array[] = [];
      for (let i = 0; i < paramNames.length; i++) {
        const col = await invoke("flow_get_column", { sampleId: "hier-1", param: paramNames[i] });
        columns[i] = new Float32Array(col);
      }
      flow.loadSample("hier-1", columns, paramNames);
      const comp = flow.applyCompensation("hier-1", {
        fluorochromes: summary.spillover.fluorochromes,
        matrix: summary.spillover.matrix,
        source: "file",
      });
      const populations = [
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
      const cols = paramNames.map((n: string) => flow.getColumn("hier-1", n));
      const indices = flow.resolvePopulationIndices(cols, paramNames, populations);
      const stats = flow.computePopulationStats(cols, paramNames, populations, indices);
      const table = flow.buildPopulationStatsTable(stats, paramNames);
      const csv = [table.columns.join(","), ...table.rows.map((r: (string | null)[]) => r.join(","))].join("\n");
      await app.native.writeFile("/mock/home/population-stats-hier.csv", csv);
      const byName = Object.fromEntries(stats.map((s: { name: string }) => [s.name, s]));
      const plotNames = ["FITC+", "FITC+PE+", "FITC-only"];
      const Plotly = await flow.loadPlotly();
      const svgUrl = await Plotly.toImage(
        {
          data: [{ type: "bar", x: plotNames, y: plotNames.map((n) => byName[n].pctParent) }],
          layout: { title: { text: "Nested populations (% parent)" }, yaxis: { title: { text: "% Parent" } } },
        },
        { format: "svg", width: 640, height: 480, scale: 1 },
      );
      const svg = decodeURIComponent(svgUrl.replace(/^data:image\/svg\+xml,/, ""));
      await app.native.writeFile("/mock/home/populations-hier.svg", svg);
      const gatingMl = flow.exportGatingMl({ ...ref, gating: { populations } });
      await app.native.writeFile("/mock/home/gating-hier.xml", gatingMl);
      const paramStats = (popName: string, param: string) => {
        const s = byName[popName].params.find((p: { param: string }) => p.param === param);
        return { median: s.median, mean: s.mean, count: s.count };
      };
      return {
        compApplied: comp.applied,
        // name -> [count, pctParent, pctGrandparent, pctTotal]
        freq: Object.fromEntries(
          stats.map((s: { name: string; count: number; pctParent: number; pctGrandparent: number; pctTotal: number }) => [
            s.name,
            [s.count, s.pctParent, s.pctGrandparent, s.pctTotal],
          ]),
        ),
        dpFitc: paramStats("FITC+PE+", "FITC-A"),
        dpPe: paramStats("FITC+PE+", "PE-A"),
        fitcOnlyFitc: paramStats("FITC-only", "FITC-A"),
        fitcOnlyPe: paramStats("FITC-only", "PE-A"),
        tableHead: table.rows.map((r: (string | null)[]) => r.slice(0, 5)),
        // FITC-A median cells found by header name (sweep 137: the
        // hard-coded column 31 silently re-pointed at another stat
        // if the per-parameter block ever changed width/order).
        dpFitcMedianCell: table.rows[4][table.columns.indexOf("FITC-A median")],
        fitcOnlyFitcMedianCell: table.rows[6][table.columns.indexOf("FITC-A median")],
        plotY: plotNames.map((n) => byName[n].pctParent),
        svgHasDp: svg.includes("FITC+PE+"),
        svgHasTitle: svg.includes("Nested populations"),
        gatingMl,
        files: app.mock.listFiles(),
        sampledComp: [1800, 1999].map((e) => [cols[2][e], cols[3][e], cols[4][e]]),
      };
    },
    bytes,
  );

  expect(result.compApplied).toBe(true);
  // (b) Exact nested counts + frequencies (parent-child exclusions
  // propagate): DP (200) is inside FITC+ (800) but outside FITC-only
  // (600); the boolean NOT excludes all 500 PE+ from the 2000 root.
  const wantFreq: Record<string, [number, number, number, number]> = {
    "All events": [2000, 100, 100, 100],
    "FITC+": [800, 40, 40, 40],
    "PE+": [500, 25, 25, 25],
    "APC+": [100, 5, 5, 5],
    "FITC+PE+": [200, 25, 10, 10],
    "FITC+PE+APC-": [200, 100, 25, 10],
    "FITC-only": [600, 75, 30, 30],
    "FITC+NOT-PE+": [1500, 75, 75, 75],
  };
  for (const [name, want] of Object.entries(wantFreq)) {
    const got = result.freq[name] as number[];
    expect(got[0], `${name} count`).toBe(want[0]);
    expect(Math.abs(got[1] - want[1]), `${name} %Parent`).toBeLessThan(1e-9);
    expect(Math.abs(got[2] - want[2]), `${name} %Grandparent`).toBeLessThan(1e-9);
    expect(Math.abs(got[3] - want[3]), `${name} %Total`).toBeLessThan(1e-9);
  }
  // Parent-child partition: FITC-only + DP exactly refill FITC+.
  expect(result.freq["FITC-only"][0] + result.freq["FITC+PE+"][0]).toBe(result.freq["FITC+"][0]);

  // (c) Independent stats oracle: gate the Cramer-compensated rows in
  // this test by the hierarchy rules, then type-6 median / mean.
  const compRows = observedF32.map((row) => oracleCompensated(row));
  const inGate = (e: number, fluor: number, min?: number, max?: number) => {
    const v = compRows[e][fluor];
    return (min === undefined || v >= min) && (max === undefined || v < max);
  };
  const FITC = 0;
  const PE = 1;
  const dpIdx = compRows.map((_, e) => e).filter((e) => inGate(e, FITC, 1000) && inGate(e, PE, 1000));
  const fitcOnlyIdx = compRows.map((_, e) => e).filter((e) => inGate(e, FITC, 1000) && inGate(e, PE, undefined, 1000));
  expect(dpIdx.length).toBe(200);
  expect(fitcOnlyIdx.length).toBe(600);
  const checks: [string, number[], { median: number; mean: number; count: number }, string | null][] = [
    ["DP FITC-A", dpIdx.map((e) => compRows[e][FITC]), result.dpFitc, result.dpFitcMedianCell],
    ["DP PE-A", dpIdx.map((e) => compRows[e][PE]), result.dpPe, null],
    ["FITC-only FITC-A", fitcOnlyIdx.map((e) => compRows[e][FITC]), result.fitcOnlyFitc, result.fitcOnlyFitcMedianCell],
    ["FITC-only PE-A", fitcOnlyIdx.map((e) => compRows[e][PE]), result.fitcOnlyPe, null],
  ];
  let maxStatErr = 0;
  for (const [label, oracleVals, got, cell] of checks) {
    const wantMedian = medianOf(oracleVals);
    const wantMean = meanOf(oracleVals);
    expect(got.count, `${label} param count`).toBe(oracleVals.length);
    maxStatErr = Math.max(maxStatErr, Math.abs(got.median - wantMedian), Math.abs(got.mean - wantMean));
    expect(Math.abs(got.median - wantMedian), `${label} median got ${got.median} want ${wantMedian}`).toBeLessThan(
      0.02 + 1e-4 * Math.abs(wantMedian),
    );
    expect(Math.abs(got.mean - wantMean), `${label} mean got ${got.mean} want ${wantMean}`).toBeLessThan(
      0.02 + 1e-4 * Math.abs(wantMean),
    );
    if (cell !== null) {
      // Exported table cell is formatFlowValue (6 sig. figs) of the median.
      expect(Math.abs(Number(cell) - wantMedian), `${label} exported median cell ${cell}`).toBeLessThan(
        0.02 + 1e-3 * Math.abs(wantMedian),
      );
    }
  }
  console.log(`comp2 hierarchy: max|stat-oracle err|=${maxStatErr}`);

  // Exported table head rows carry the nested frequencies verbatim.
  expect(result.tableHead).toEqual([
    ["All events", "100", "100", "100", "2000"],
    ["FITC+", "40", "40", "40", "800"],
    ["PE+", "25", "25", "25", "500"],
    ["APC+", "5", "5", "5", "100"],
    ["FITC+PE+", "25", "10", "10", "200"],
    ["FITC+PE+APC-", "100", "25", "10", "200"],
    ["FITC-only", "75", "30", "30", "600"],
    ["FITC+NOT-PE+", "75", "75", "75", "1500"],
  ]);
  // Plot + Gating-ML + written exports carry the nested names/values.
  expect(result.plotY).toEqual([40, 25, 75]);
  expect(result.svgHasDp).toBe(true);
  expect(result.svgHasTitle).toBe(true);
  expect(result.gatingMl).toContain("FITC+PE+");
  expect(result.gatingMl).toContain("FITC-only");
  expect(result.files).toEqual(
    expect.arrayContaining([
      "/mock/home/population-stats-hier.csv",
      "/mock/home/populations-hier.svg",
      "/mock/home/gating-hier.xml",
    ]),
  );
  // Sampled DP events recover their true clusters after compensation.
  [1800, 1999].forEach((e, r) => {
    const expected = oracleCompensated(observedF32[e]);
    result.sampledComp[r].forEach((gotVal: number, i: number) => {
      expect(Math.abs(gotVal - expected[i]), `DP event ${e} fluor ${i}`).toBeLessThan(
        0.02 + 1e-4 * Math.abs(expected[i]),
      );
    });
  });
});


