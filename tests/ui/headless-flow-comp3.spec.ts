// Round 24 Lane E: FlowJo compensation E2E extension (comp3).
// Builds on the landed headless-flow-comp.spec.ts (#325, runtime FCS +
// Cramer oracle) and the FROZEN #333 comp2 spec (label variants,
// 3-level hierarchy, stats export) — this file is separate so frozen
// work is never edited, and neither #325 nor #333 shapes are repeated
// except as same-file controls. Sample hunt verdict: no usable
// clearly-public real compensation sample exists offline in-repo
// (tests/testdata/fcs/ fixtures are hand-built synthetics; the shared
// corpus in flow.rs corpus() is absent on this machine; docs carry no
// download link), so ALL data here is runtime-generated from a seeded
// PRNG — no blob, no fixture read, no download.
//
// What is new here beyond #333:
//   (a) Spillover SPELLING CASE family — bare-spill case variants
//       (spill / Spill / sPiLl: production renames any-case bare SPILL
//       to $SPILL, the mock uppercases keys; both FIND the matrix),
//       order-independent precedence (loser first still loses),
//       bare-lowercase beating $COMP, and unsupported neighbours
//       ($SPILLOVERS, SPILLS, $SPILLX, bare comp) reporting nothing.
//       Lowercase-$ spellings ($spillover/$spill/$comp, padded
//       " $SPILLOVER ") are IMPORT-PROBED ONLY in test (a2) with NO
//       outcome assertion: production truth (crate exact keys +
//       Rust normalise_pairs canonicalisation, fixed in Round 24)
//       and the mock disagree there by construction — the mock
//       uppercases TEXT keys and would enshrine a divergence if
//       asserted. Production truth is pinned in tests/plane24/e.ts
//       and the Rust unit pin, not here.
//   (b) Hierarchy depth 5 levels (All -> FITC+ -> FITC+PE+ ->
//       FITC+PE+APC+ -> boolean-AND child), boolean NOT/AND/OR under
//       non-root parents, boolean twins of range gates, a root OR
//       referencing the deep triple-positive node, and an EMPTY
//       boolean child at depth (TP-NOT-PE: count 0, null stats).
//   (c) Stats export oracle at depth — percent-of-parent CHAIN
//       (TP/All == (TP/DP)*(DP/FITC)*(FITC/All) as exact fractions),
//       triple-positive APC-A median/p25/p75/mean vs an independent
//       Cramer + type-6-quantile oracle, exported-table cells found
//       by header name, empty-population exported nulls.
//
// Ground truth by construction: observed = true x SPILL (rows = source
// fluorochrome, cols = detector), so compensation must recover
// true = observed x SPILL^-1. Populations (true medians FITC/PE/APC):
// 700 DN, 500 FITC-only, 300 PE-only, 100 APC-only, 200 DP, 200 TP —
// clusters sit >9 sigma from every gate threshold, counts exact.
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
  [700, [100, 100, 100]],
  [500, [10000, 100, 100]],
  [300, [100, 8000, 100]],
  [100, [100, 100, 12000]],
  [200, [10000, 8000, 100]],
  [200, [10000, 8000, 12000]],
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
 *  case under test uses. */
function generateFcs(spillKeywords: [string, string][]): {
  bytes: number[];
  observedF32: number[][];
} {
  const rand = mulberry32(20261224);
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
  for (const [count, medians] of POPULATIONS) {
    for (let k = 0; k < count; k++) {
      const trueVals = medians.map((m) => m * Math.exp(0.25 * gauss()));
      const observed = [0, 1, 2].map((i) => trueVals.reduce((sum, t, j) => sum + t * SPILL[j][i], 0));
      const fsc = 50000 * Math.exp(0.25 * gauss());
      const ssc = 20000 * Math.exp(0.3 * gauss());
      events.push([fsc, ssc, ...observed]);
    }
  }
  const data = new ArrayBuffer(events.length * 5 * 4);
  const view = new DataView(data);
  events.forEach((e, idx) => {
    e.forEach((v, p) => view.setFloat32((idx * 5 + p) * 4, v, true));
  });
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
    ["$CYT", "BD LSRFortessa (mock) gen3"],
    ["$FIL", "runtime-gen-comp3.fcs"],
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
  return { bytes: Array.from(out), observedF32 };
}

/** Independent oracle inverse via det/adjugate (Cramer) — deliberately
 *  NOT the app's Gauss-Jordan invertMatrix. */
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

/** R type-6 quantile (h = (n+1)p) re-derived here for the stats oracle. */
function quantileType6(sorted: number[], p: number): number {
  const n = sorted.length;
  const h = (n + 1) * p;
  if (h <= 1) return sorted[0];
  if (h >= n) return sorted[n - 1];
  const lo = Math.floor(h);
  const frac = h - lo;
  return sorted[lo - 1] * (1 - frac) + sorted[lo] * frac;
}
const quantileOf = (values: number[], p: number) => quantileType6([...values].sort((a, b) => a - b), p);
const medianOf = (values: number[]) => quantileOf(values, 0.5);
const meanOf = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

const SAMPLED = [0, 699, 700, 1199, 1200, 1499, 1500, 1599, 1600, 1799, 1800, 1999];

test("(a) spillover spelling CASE family: bare variants found, precedence order-free, neighbours refused", async ({ page }) => {
  await openHeadlessApp(page);
  const spill = spillValue(SPILL);
  const identity = spillValue(IDENTITY);
  // [caseId, TEXT entries, expected reported matrix (null = none)].
  // Every case here AGREES between production (post-Round-24-fix
  // canonicalisation) and the mock — lowercase-$ spellings are the
  // divergent family and are probed without assertion in (a2).
  const cases: [string, [string, string][], number[][] | null][] = [
    ["v-barelower", [["spill", spill]], SPILL],
    ["v-baremixed", [["Spill", spill]], SPILL],
    ["v-baremixed2", [["sPiLl", spill]], SPILL],
    ["v-exact", [["$SPILLOVER", spill]], SPILL],
    // Precedence: the loser carries IDENTITY so a wrong pick shows.
    ["p-barelower-comp", [["spill", spill], ["$COMP", identity]], SPILL],
    ["p-comp-first", [["$COMP", identity], ["spill", spill]], SPILL],
    ["p-over-barelower", [["$SPILLOVER", identity], ["spill", spill]], IDENTITY],
    // Unsupported neighbours: nothing reported, nothing applied.
    ["u-spillovers", [["$SPILLOVERS", spill]], null],
    ["u-spills", [["SPILLS", spill]], null],
    ["u-spillx", [["$SPILLX", spill]], null],
    ["u-barecomp-lower", [["comp", spill]], null],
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
      const sampled = [0, 699, 700, 1199, 1200, 1499, 1500, 1599, 1600, 1799, 1800, 1999];
      const out: Record<string, unknown> = {};
      for (const { id, bytes } of arg as { id: string; bytes: number[] }[]) {
        const path = `/mock/home/${id}.fcs`;
        app.mock.setFileBytes(path, bytes);
        const summary = await flow.importFcs(path, id);
        const paramNames = summary.parameters.map((p: { name: string }) => p.name);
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
    got.compFluorRows!.forEach((compRow, r) => {
      const eventIndex = SAMPLED[r];
      const observedRow = observedF32[eventIndex];
      const expected = wantMatrix === IDENTITY ? observedRow : oracleCompensated(observedRow);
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
  console.log(`comp3 variants: max|got-oracle|=${maxOracleErr} (${maxErrByCase}) over ${cases.length} cases`);
});

test("(a2) lowercase-$ spellings: mock-divergence probe (import only, NO outcome assertion)", async ({ page }) => {
  await openHeadlessApp(page);
  const spill = spillValue(SPILL);
  // DOCUMENTED DIVERGENCE — read before asserting anything here:
  // production (flow-fcs exact keys + Rust normalise_pairs) missed
  // lone lowercase-$ spillover keywords pre-Round-24 and canonicalises
  // them post-fix; the mock uppercases TEXT keys so it recognises
  // them regardless. Asserting the mock outcome would enshrine the
  // divergence (#333 precedent), so this probe asserts only that the
  // files IMPORT (eventCount exact) and LOGS the mock outcome.
  // Padded " $SPILLOVER " is the mirror case: mock misses it (no trim
  // on keys), post-fix production finds it.
  const probeIds = ["d-lower-spillover", "d-lower-spill", "d-lower-comp", "d-padded-spillover"];
  const entries: [string, [string, string][]][] = [
    ["d-lower-spillover", [["$spillover", spill]]],
    ["d-lower-spill", [["$spill", spill]]],
    ["d-lower-comp", [["$comp", spill]]],
    ["d-padded-spillover", [[" $SPILLOVER ", spill]]],
  ];
  const payload = entries.map(([id, kw]) => ({ id, bytes: generateFcs(kw).bytes }));
  const result = await e2e(
    page,
    async (app, arg) => {
      const flow = app.flow;
      const out: Record<string, unknown> = {};
      for (const { id, bytes } of arg as { id: string; bytes: number[] }[]) {
        app.mock.setFileBytes(`/mock/home/${id}.fcs`, bytes);
        const summary = await flow.importFcs(`/mock/home/${id}.fcs`, id);
        out[id] = { eventCount: summary.eventCount, spillFound: summary.spillover !== null };
      }
      return out;
    },
    payload,
  );
  for (const id of probeIds) {
    const got = result[id] as { eventCount: number; spillFound: boolean };
    expect(got.eventCount, `${id} must still import all events`).toBe(TOTAL);
    console.log(`comp3 DIVERGENCE-DOCUMENTED ${id}: mock spillFound=${got.spillFound} (production truth pinned in plane24/e.ts, not asserted here)`);
  }
});

test("(b)+(c) 5-level hierarchy + boolean-at-depth + empty pop propagate to plot, Gating-ML, exported table (oracle-checked)", async ({ page }) => {
  await openHeadlessApp(page);
  const { bytes, observedF32 } = generateFcs([["$SPILLOVER", spillValue(SPILL)]]);

  const result = await e2e(
    page,
    async (app, byteArr) => {
      const flow = app.flow;
      app.mock.setFileBytes("/mock/home/runtime-gen-comp3.fcs", byteArr);
      const summary = await flow.importFcs("/mock/home/runtime-gen-comp3.fcs", "deep-1");
      const ref = flow.buildFlowSampleRef(summary);
      const paramNames = summary.parameters.map((p: { name: string }) => p.name);
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const columns: Float32Array[] = [];
      for (let i = 0; i < paramNames.length; i++) {
        const col = await invoke("flow_get_column", { sampleId: "deep-1", param: paramNames[i] });
        columns[i] = new Float32Array(col);
      }
      flow.loadSample("deep-1", columns, paramNames);
      const comp = flow.applyCompensation("deep-1", {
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
      const cols = paramNames.map((n: string) => flow.getColumn("deep-1", n));
      const indices = flow.resolvePopulationIndices(cols, paramNames, populations);
      const stats = flow.computePopulationStats(cols, paramNames, populations, indices);
      const table = flow.buildPopulationStatsTable(stats, paramNames);
      const apcMedianCol = table.columns.indexOf("APC-A median");
      const csv = [table.columns.join(","), ...table.rows.map((r: (string | null)[]) => r.join(","))].join("\n");
      await app.native.writeFile("/mock/home/population-stats-deep.csv", csv);
      const byName = Object.fromEntries(stats.map((s: { name: string }) => [s.name, s]));
      const plotNames = ["FITC+PE+APC+", "FITC+PE+APC+AND", "TP-NOT-PE"];
      const Plotly = await flow.loadPlotly();
      const svgUrl = await Plotly.toImage(
        {
          data: [{ type: "bar", x: plotNames, y: plotNames.map((n) => byName[n].pctParent) }],
          layout: { title: { text: "Deep populations (% parent)" }, yaxis: { title: { text: "% Parent" } } },
        },
        { format: "svg", width: 640, height: 480, scale: 1 },
      );
      const svg = decodeURIComponent(svgUrl.replace(/^data:image\/svg\+xml,/, ""));
      await app.native.writeFile("/mock/home/populations-deep.svg", svg);
      const gatingMl = flow.exportGatingMl({ ...ref, gating: { populations } });
      await app.native.writeFile("/mock/home/gating-deep.xml", gatingMl);
      const tpApc = byName["FITC+PE+APC+"].params.find((p: { param: string }) => p.param === "APC-A");
      const rowOf = (name: string) => table.rows.find((r: (string | null)[]) => r[0] === name);
      return {
        compApplied: comp.applied,
        freq: Object.fromEntries(
          stats.map((s: { name: string; count: number; pctParent: number; pctGrandparent: number; pctTotal: number }) => [
            s.name,
            [s.count, s.pctParent, s.pctGrandparent, s.pctTotal],
          ]),
        ),
        tpApc: { median: tpApc.median, p25: tpApc.p25, p75: tpApc.p75, mean: tpApc.mean, count: tpApc.count },
        tableHead: table.rows.map((r: (string | null)[]) => r.slice(0, 5)),
        tpRowHead: rowOf("FITC+PE+APC+")!.slice(0, 5),
        tpApcMedianCell: rowOf("FITC+PE+APC+")![apcMedianCol],
        emptyRowHead: rowOf("TP-NOT-PE")!.slice(0, 5),
        emptyApcMedianCell: rowOf("TP-NOT-PE")![apcMedianCol],
        plotY: plotNames.map((n) => byName[n].pctParent),
        svgHasTp: svg.includes("FITC+PE+APC+AND"),
        svgHasTitle: svg.includes("Deep populations"),
        gatingMl,
        files: app.mock.listFiles(),
        sampledComp: [1800, 1999].map((e) => [cols[2][e], cols[3][e], cols[4][e]]),
      };
    },
    bytes,
  );

  expect(result.compApplied).toBe(true);
  const wantFreq: Record<string, [number, number, number, number]> = {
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
  for (const [name, want] of Object.entries(wantFreq)) {
    const got = result.freq[name] as number[];
    expect(got[0], `${name} count`).toBe(want[0]);
    expect(Math.abs(got[1] - want[1]), `${name} %Parent`).toBeLessThan(1e-9);
    expect(Math.abs(got[2] - want[2]), `${name} %Grandparent`).toBeLessThan(1e-9);
    expect(Math.abs(got[3] - want[3]), `${name} %Total`).toBeLessThan(1e-9);
  }
  // Partitions at depth + boolean/range twin equality.
  expect(result.freq["FITC-only"][0] + result.freq["FITC+PE+"][0]).toBe(result.freq["FITC+"][0]);
  expect(result.freq["FITC+PE+APC+"][0] + result.freq["FITC+PE+APC-"][0]).toBe(result.freq["FITC+PE+"][0]);
  expect(result.freq["DP-NOT-APC"][0]).toBe(result.freq["FITC+PE+APC-"][0]);
  expect(result.freq["FITC-NOTPE"][0]).toBe(result.freq["FITC-only"][0]);
  expect(result.freq["DP-BOOL"][0]).toBe(result.freq["FITC+PE+"][0]);
  // (c) Percent-of-parent CHAIN oracle: TP share of All reconstructed
  // by multiplying the three link fractions from the returned counts.
  const chainProduct =
    (result.freq["FITC+PE+APC+"][0] / result.freq["FITC+PE+"][0]) *
    (result.freq["FITC+PE+"][0] / result.freq["FITC+"][0]) *
    (result.freq["FITC+"][0] / result.freq["All events"][0]);
  expect(Math.abs(chainProduct - result.freq["FITC+PE+APC+"][0] / TOTAL)).toBeLessThan(1e-12);
  expect(Math.abs(chainProduct - 0.1)).toBeLessThan(1e-12);

  // Independent TP APC-A oracle stats from Cramer-compensated rows.
  const compRows = observedF32.map((row) => oracleCompensated(row));
  const tpApcVals = compRows
    .filter((r) => r[0] >= 1000 && r[1] >= 1000 && r[2] >= 1000)
    .map((r) => r[2]);
  expect(tpApcVals.length).toBe(200);
  expect(result.tpApc.count).toBe(200);
  let maxStatErr = 0;
  const statChecks: [string, number, number][] = [
    ["median", medianOf(tpApcVals), result.tpApc.median],
    ["p25", quantileOf(tpApcVals, 0.25), result.tpApc.p25],
    ["p75", quantileOf(tpApcVals, 0.75), result.tpApc.p75],
    ["mean", meanOf(tpApcVals), result.tpApc.mean],
  ];
  for (const [label, want, gotVal] of statChecks) {
    maxStatErr = Math.max(maxStatErr, Math.abs(gotVal - want));
    expect(Math.abs(gotVal - want), `TP APC-A ${label} got ${gotVal} want ${want}`).toBeLessThan(0.02 + 1e-4 * Math.abs(want));
  }
  console.log(`comp3 deep: max|stat-oracle err|=${maxStatErr}`);
  // Exported cells: TP APC-A median (6 sig figs) + deep head rows.
  expect(Math.abs(Number(result.tpApcMedianCell) - medianOf(tpApcVals))).toBeLessThan(0.02 + 1e-3 * Math.abs(medianOf(tpApcVals)));
  expect(result.tpRowHead[0]).toBe("FITC+PE+APC+");
  expect(Math.abs(Number(result.tpRowHead[1]) - 50)).toBeLessThan(1e-9);
  expect(Math.abs(Number(result.tpRowHead[2]) - 22.2222)).toBeLessThan(5e-4);
  expect(result.tpRowHead[3]).toBe("10");
  expect(result.tpRowHead[4]).toBe("200");
  expect(result.emptyRowHead).toEqual(["TP-NOT-PE", "0", "0", "0", "0"]);
  expect(result.emptyApcMedianCell).toBeNull();
  // Plot + Gating-ML + written exports carry the deep names/values.
  expect(result.plotY).toEqual([50, 100, 0]);
  expect(result.svgHasTp).toBe(true);
  expect(result.svgHasTitle).toBe(true);
  expect(result.gatingMl).toContain("FITC+PE+APC+AND");
  expect(result.gatingMl).toContain("TP-NOT-PE");
  expect(result.files).toEqual(
    expect.arrayContaining([
      "/mock/home/population-stats-deep.csv",
      "/mock/home/populations-deep.svg",
      "/mock/home/gating-deep.xml",
    ]),
  );
  [1800, 1999].forEach((e, r) => {
    const expected = oracleCompensated(observedF32[e]);
    result.sampledComp[r].forEach((gotVal: number, i: number) => {
      expect(Math.abs(gotVal - expected[i]), `TP event ${e} fluor ${i}`).toBeLessThan(0.02 + 1e-4 * Math.abs(expected[i]));
    });
  });
});
