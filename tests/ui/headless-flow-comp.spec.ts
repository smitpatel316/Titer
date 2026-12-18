// Round 22 Lane E (Smit Dec 16 ask): FlowJo compensation gap extension
// on top of the landed headless-flow.spec.ts (blob fixture, population
// percentages ±1.5pp). This spec closes its two gaps:
//   1. Runtime-generated data — the FCS bytes are built here from a
//      seeded PRNG (no committed blob, no fixture file read).
//   2. Per-event oracle — compensated values are checked against an
//      independent Cramer-rule inverse computed in this test (never
//      the app's invertMatrix), for sampled events from every true
//      population, plus exact gate counts (300/200/100 of 1000) and
//      bit-identical FSC/SSC passthrough (labels/exclusions preserved:
//      parameter order, fluor labels, population names, all 1000
//      events accounted for, double-negatives excluded from every
//      positive gate).
// Ground truth by construction: observed = true x S with the
// non-symmetric SPILL below (S rows = source fluor, cols = detector),
// so compensation must recover true = observed x S^-1. Stored FCS
// values are Float32; the oracle runs on the Float32-rounded observed
// row the app actually read, so its tolerance stays tight.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const PARAMS = ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"];
const FLUORS = ["FITC-A", "PE-A", "APC-A"];
const SPILL = [
  [1.0, 0.15, 0.02],
  [0.08, 1.0, 0.1],
  [0.01, 0.03, 1.0],
];
// (count, true FITC/PE/APC medians) — 400 DN, 300 FITC+, 200 PE+, 100 APC+.
const POPULATIONS: [number, [number, number, number]][] = [
  [400, [100, 100, 100]],
  [300, [10000, 100, 100]],
  [200, [100, 8000, 100]],
  [100, [100, 100, 12000]],
];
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

/** Build the synthetic FCS in memory and keep the true values. */
function generateFcs(): { bytes: number[]; trueFluor: number[][] } {
  const rand = mulberry32(20261216);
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
  const spill = "3," + FLUORS.join(",") + "," + SPILL.flat().join(",");
  const keywords: [string, string][] = [
    ["$BEGINANALYSIS", "0"],
    ["$ENDANALYSIS", "0"],
    ["$BYTEORD", "1,2,3,4"],
    ["$DATATYPE", "F"],
    ["$MODE", "L"],
    ["$PAR", String(PARAMS.length)],
    ["$TOT", String(events.length)],
    ["$CYT", "BD LSRFortessa (mock) gen"],
    ["$FIL", "runtime-gen-comp.fcs"],
    ["$SPILLOVER", spill],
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
  return { bytes: Array.from(out), trueFluor };
}

/** Independent oracle inverse of SPILL via det/adjugate (Cramer) —
 *  deliberately NOT the app's Gauss-Jordan invertMatrix, so a
 *  transposed or mis-scaled app inverse cannot agree by construction. */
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

const oracleExpected = (observedRow: number[]) => {
  const inv = oracleInverse(SPILL);
  return [0, 1, 2].map((i) => observedRow.reduce((s, v, j) => s + v * inv[j][i], 0));
};

test("FlowJo compensation (runtime-generated): oracle values, exact gate counts, passthrough", async ({ page }) => {
  await openHeadlessApp(page);
  const { bytes, trueFluor } = generateFcs();

  const result = await e2e(
    page,
    async (app, byteArr) => {
      const flow = app.flow;
      app.mock.setFileBytes("/mock/home/runtime-gen-comp.fcs", byteArr);
      const summary = await flow.importFcs("/mock/home/runtime-gen-comp.fcs", "runtime-1");
      const ref = flow.buildFlowSampleRef(summary);
      const paramNames = summary.parameters.map((p: { name: string }) => p.name);
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const columns: Float32Array[] = [];
      for (let i = 0; i < paramNames.length; i++) {
        const col = await invoke("flow_get_column", { sampleId: "runtime-1", param: paramNames[i] });
        columns[i] = new Float32Array(col);
      }
      flow.loadSample("runtime-1", columns, paramNames);
      const sampled = [0, 1, 399, 400, 401, 699, 700, 899, 900, 999];
      const pick = (cols: Float32Array[] | (Float32Array | undefined)[]) =>
        sampled.map((e) => cols.map((c) => (c ? c[e] : undefined)));
      const rawFluor = pick(
        paramNames.map((n: string, i: number) => (n.startsWith("FSC") || n.startsWith("SSC") ? undefined : columns[i])),
      );
      const rawPass = {
        fsc: paramNames.map((n: string) => n).includes("FSC-A") ? sampled.map((e) => columns[0][e]) : [],
        ssc: sampled.map((e) => columns[1][e]),
      };
      const populations = [
        { id: "all", name: "All events", parentId: null },
        { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
        { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
        { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
      ];
      const statsOf = () => {
        const cols = paramNames.map((n: string) => flow.getColumn("runtime-1", n));
        const indices = flow.resolvePopulationIndices(cols, paramNames, populations);
        return flow.computePopulationStats(cols, paramNames, populations, indices);
      };
      const rawStats = statsOf();
      const comp = flow.applyCompensation("runtime-1", {
        fluorochromes: summary.spillover.fluorochromes,
        matrix: summary.spillover.matrix,
        source: "file",
      });
      const compCols = paramNames.map((n: string) => flow.getColumn("runtime-1", n));
      const compFluorRows = sampled.map((e) => [compCols[2][e], compCols[3][e], compCols[4][e]]);
      const passAfter = { fsc: sampled.map((e) => compCols[0][e]), ssc: sampled.map((e) => compCols[1][e]) };
      const stats = statsOf();
      const byName = Object.fromEntries(
        stats.map((s: { name: string; pctTotal: number; count: number }) => [s.name, s]),
      );
      const rawByName = Object.fromEntries(rawStats.map((s: { name: string; pctTotal: number }) => [s.name, s]));
      const table = flow.buildPopulationStatsTable(stats, paramNames);
      const Plotly = await flow.loadPlotly();
      const positives = ["FITC+", "PE+", "APC+"];
      const svgUrl = await Plotly.toImage(
        {
          data: [{ type: "bar", x: positives, y: positives.map((n) => byName[n].pctTotal) }],
          layout: { title: { text: "Population (% of total)" }, yaxis: { title: { text: "% Total" } } },
        },
        { format: "svg", width: 640, height: 480, scale: 1 },
      );
      const svg = decodeURIComponent(svgUrl.replace(/^data:image\/svg\+xml,/, ""));
      const gatingMl = flow.exportGatingMl({ ...ref, gating: { populations } });
      return {
        eventCount: summary.eventCount,
        instrument: summary.instrument,
        params: paramNames,
        spillFluors: summary.spillover.fluorochromes,
        spillMatrix: summary.spillover.matrix,
        compApplied: comp.applied,
        rawFluor,
        rawPass,
        compFluorRows,
        passAfter,
        pct: Object.fromEntries(positives.map((n) => [n, byName[n].pctTotal])),
        counts: Object.fromEntries(stats.map((s: { name: string; count: number }) => [s.name, s.count])),
        rawPePct: rawByName["PE+"].pctTotal,
        tableColumns: table.columns.slice(0, 5),
        tableRowNames: table.rows.map((r: (string | null)[]) => r[0]),
        svgHasTitle: svg.includes("Population"),
        svgHasFitc: svg.includes("FITC"),
        // Sweep 137: a bare includes("30") matches SVG coordinates
        // (300, 30.5, ...) whatever the bars say — only the rendered
        // tick/value text node counts.
        svgHas30: svg.includes(">30<"),
        gatingMl,
        sampled,
      };
    },
    bytes,
  );

  // Import labels/matrix preserved exactly through the mock bridge.
  expect(result.eventCount).toBe(1000);
  expect(result.instrument).toContain("Fortessa");
  expect(result.params).toEqual(PARAMS);
  expect(result.spillFluors).toEqual(FLUORS);
  expect(result.spillMatrix).toEqual(SPILL);
  expect(result.compApplied).toBe(true);

  // Oracle self-check: S x S^-1 = I to 1e-12 (Cramer inverse above).
  const inv = oracleInverse(SPILL);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const v = SPILL[i].reduce((s, x, k) => s + x * inv[k][j], 0);
      expect(Math.abs(v - (i === j ? 1 : 0))).toBeLessThan(1e-12);
    }
  }

  // Per-event compensated values vs the independent oracle, computed
  // from the Float32 observed row the app read; and vs the true values
  // used to build that row (recovery). Tolerance covers Float32 column
  // storage of the compensated result only.
  let maxOracleErr = 0;
  let maxTrueErr = 0;
  result.compFluorRows.forEach((compRow, r) => {
    const eventIndex = result.sampled[r];
    const observedRow = (result.rawFluor[r] as (number | undefined)[]).slice(2) as number[];
    const expected = oracleExpected(observedRow);
    const truth = trueFluor[eventIndex];
    compRow.forEach((got: number, i: number) => {
      const tol = 0.02 + 1e-4 * Math.abs(expected[i]);
      maxOracleErr = Math.max(maxOracleErr, Math.abs(got - expected[i]));
      expect(
        Math.abs(got - expected[i]),
        `event ${eventIndex} fluor ${i}: got ${got} want ${expected[i]}`,
      ).toBeLessThan(tol);
      const tolTrue = 0.05 + 1e-4 * Math.max(...observedRow);
      maxTrueErr = Math.max(maxTrueErr, Math.abs(got - truth[i]));
      expect(
        Math.abs(got - truth[i]),
        `event ${eventIndex} recovery fluor ${i}: got ${got} true ${truth[i]}`,
      ).toBeLessThan(tolTrue);
    });
  });
  console.log(`comp oracle: max|got-oracle|=${maxOracleErr} max|got-true|=${maxTrueErr}`);

  // Exact gate counts: clusters sit >9 sigma from the 1000 threshold,
  // so membership is deterministic — 300/200/100, DN excluded (400).
  expect(result.counts["All events"]).toBe(1000);
  expect(result.counts["FITC+"]).toBe(300);
  expect(result.counts["PE+"]).toBe(200);
  expect(result.counts["APC+"]).toBe(100);
  expect(1000 - result.counts["FITC+"] - result.counts["PE+"] - result.counts["APC+"]).toBe(400);
  expect(Math.abs(result.pct["FITC+"] - 30)).toBeLessThan(1e-9);
  expect(Math.abs(result.pct["PE+"] - 20)).toBeLessThan(1e-9);
  expect(Math.abs(result.pct["APC+"] - 10)).toBeLessThan(1e-9);
  // Uncompensated PE+ is inflated by FITC spill (15% of ~10000).
  expect(result.rawPePct).toBeGreaterThan(result.pct["PE+"] + 5);

  // Non-fluorochrome passthrough is bit-identical (labels preserved).
  expect(result.passAfter.fsc).toEqual(result.rawPass.fsc);
  expect(result.passAfter.ssc).toEqual(result.rawPass.ssc);

  // Stats table labels + graph + Gating-ML export carry the same names.
  expect(result.tableColumns).toEqual(["Population", "% Parent", "% Grandparent", "% Total", "Events"]);
  expect(result.tableRowNames).toEqual(["All events", "FITC+", "PE+", "APC+"]);
  expect(result.svgHasTitle).toBe(true);
  expect(result.svgHasFitc).toBe(true);
  // Sweep 136: svgHas30 was computed but never asserted — the 30%
  // FITC+ bar's tick/value must actually render in the SVG.
  expect(result.svgHas30).toBe(true);
  expect(result.gatingMl).toContain("FITC+");
  expect(result.gatingMl).toContain("FITC-A");
  expect(result.gatingMl).toContain("PE-A");
  expect(result.gatingMl).toContain("APC-A");
});
