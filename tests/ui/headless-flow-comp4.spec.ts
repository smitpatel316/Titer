// Round 25 Lane E: FlowJo compensation E2E extension (comp4).
// Builds on landed #325 (comp), #333 (comp2: spillover spellings,
// 3-level hierarchy, stats export) and #345 (comp3: spelling
// case family, 5-level hierarchy, %-chain oracle). Wired into the
// default headless batch at gate275 (sweep 137: the sweep136 batch
// pins now list it, so dropping it cannot stay green).
//
// Sample hunt verdict (re-checked Round 25): still no usable
// clearly-public real compensation sample offline (committed FCS
// fixtures are hand-built synthetics; the shared corpus directory
// is absent on this machine; no download link in docs), so ALL
// data here is runtime-generated from a seeded PRNG.
//
// What is new beyond #325/#333/#345:
//   (a) Header/label reflection in import: $PnN/$PnB spelling variants
//       (lowercase, mixed-suffix), lowercase $fil/$cyt keys, duplicate
//       $P3N (last wins, both readers), $EXP ignored beside $FIL/$CYT,
//       and the name-override argument. Production lookup/
//       canonicalisation is case/space-insensitive per Bug #124 +
//       Plane 7 and the mock mirrors it (sweep 136 tiers; sweep 137
//       $FIL/$CYT trim + stem fallback, missing-$PnN refusal,
//       delimiter-escaped values), so the former divergent edges
//       (padded-space keys, missing $PnN/$FIL, padded/empty $FIL,
//       delimiter-escaped $FIL) are ASSERTED in (a2), not probed.
//   (b) Degenerate/identity compensation through the app store:
//       identity applies exactly, singular/zero/unknown/empty matrices
//       refuse BY NAME and leave any prior compensation intact,
//       1x1 [[2]] halves, a FITC/PE permutation swaps exactly, and
//       re-applying the file matrix recomputes from raw.
//   (c) Hierarchy DEPTH 7 (All -> FITC+ -> DP -> TP -> QUAD ->
//       FSC-lo -> boolean AND) with a 4-fluor spillover, WIDE fan-out
//       (6 root children; 4 FITC+ children incl. a boolean twin),
//       partition sums at every level, %Total chain product over four
//       links, exported-table cells by header name, and QUAD BV605-A
//       median/p25/mean vs an independent Laplace-oracle.
//
// Ground truth by construction: observed = true x SPILL4 (rows =
// source fluorochrome, cols = detector), so compensation must recover
// true = observed x SPILL4^-1. Populations (true medians FITC/PE/APC/
// BV + FSC median): 700 DN, 400 FITC-only, 200 PE-only, 100 APC-only,
// 100 BV-only, 200 DP, 150 TP, 150 QUAD (FSC 5000, all others 50000)
// — clusters sit >9 sigma from every gate threshold, counts exact.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const PARAMS = ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A", "BV605-A"];
const FLUORS = ["FITC-A", "PE-A", "APC-A", "BV605-A"];
const SPILL4 = [
  [1.0, 0.15, 0.02, 0.01],
  [0.08, 1.0, 0.1, 0.03],
  [0.01, 0.03, 1.0, 0.12],
  [0.02, 0.01, 0.05, 1.0],
];
// [count, true fluor medians, FSC median]
const POPS: [number, [number, number, number, number], number][] = [
  [700, [100, 100, 100, 100], 50000],
  [400, [10000, 100, 100, 100], 50000],
  [200, [100, 8000, 100, 100], 50000],
  [100, [100, 100, 12000, 100], 50000],
  [100, [100, 100, 100, 9000], 50000],
  [200, [10000, 8000, 100, 100], 50000],
  [150, [10000, 8000, 12000, 100], 50000],
  [150, [10000, 8000, 12000, 9000], 5000],
];
const TOTAL = POPS.reduce((s, [c]) => s + c, 0); // 2000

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

const spillValue = (m: number[][]) => `${m.length},` + FLUORS.join(",") + "," + m.flat().join(",");

interface GenOpts {
  fil?: string | null;
  cyt?: string | null;
  exp?: string | null;
  filKey?: string;
  cytKey?: string;
  pnStyle?: "exact" | "lower" | "mixed" | "padded3";
  omitPnN?: number;
  dupPn3?: boolean;
  filLast?: boolean;
  spill?: boolean;
}

/** Build the synthetic FCS in memory. Deterministic across calls
 *  (fixed seed), so observedF32 is identical for every case. */
function generateFcs(opts: GenOpts = {}): { bytes: number[]; observedF32: number[][] } {
  const rand = mulberry32(20261225);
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
  for (const [count, medians, fscMedian] of POPS) {
    for (let k = 0; k < count; k++) {
      const trueVals = medians.map((m) => m * Math.exp(0.25 * gauss()));
      const observed = [0, 1, 2, 3].map((i) => trueVals.reduce((sum, t, j) => sum + t * SPILL4[j][i], 0));
      const fsc = fscMedian * Math.exp(0.25 * gauss());
      const ssc = 20000 * Math.exp(0.3 * gauss());
      events.push([fsc, ssc, ...observed]);
    }
  }
  const data = new ArrayBuffer(events.length * 6 * 4);
  const view = new DataView(data);
  events.forEach((e, idx) => {
    e.forEach((v, p) => view.setFloat32((idx * 6 + p) * 4, v, true));
  });
  const observedF32 = events.map((_, idx) =>
    [2, 3, 4, 5].map((p) => view.getFloat32((idx * 6 + p) * 4, true)),
  );
  const pnKey = (i: number, suffix: "N" | "B"): string => {
    const style = opts.pnStyle ?? "exact";
    if (style === "lower") return `$p${i}${suffix.toLowerCase()}`;
    if (style === "mixed") return `$P${i}${suffix.toLowerCase()}`;
    if (style === "padded3" && i === 3 && suffix === "N") return " $P3N ";
    return `$P${i}${suffix}`;
  };
  const keywords: [string, string][] = [
    ["$BEGINANALYSIS", "0"],
    ["$ENDANALYSIS", "0"],
    ["$BYTEORD", "1,2,3,4"],
    ["$DATATYPE", "F"],
    ["$MODE", "L"],
    ["$PAR", String(PARAMS.length)],
    ["$TOT", String(events.length)],
  ];
  if (opts.cyt !== null) keywords.push([opts.cytKey ?? "$CYT", opts.cyt ?? "BD LSRFortessa (mock) gen4"]);
  if (opts.exp != null) keywords.push(["$EXP", opts.exp]);
  if (!opts.filLast && opts.fil !== null) keywords.push([opts.filKey ?? "$FIL", opts.fil ?? "Baseline Sample.fcs"]);
  if (opts.spill !== false) keywords.push(["$SPILLOVER", spillValue(SPILL4)]);
  PARAMS.forEach((name, i) => {
    if (opts.omitPnN !== i + 1) keywords.push([pnKey(i + 1, "N"), name]);
    keywords.push([pnKey(i + 1, "B"), "32"], [`$P${i + 1}R`, "262144"]);
  });
  if (opts.dupPn3) keywords.push(["$P3N", "FITC-DUP"]);
  if (opts.filLast && opts.fil !== null) keywords.push([opts.filKey ?? "$FIL", opts.fil ?? "Baseline Sample.fcs"]);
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

/** Independent oracle inverse via Laplace det/cofactor (generic n) —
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
const oracleCompensated = (observedRow: number[]) => {
  const inv = oracleInverse(SPILL4);
  return [0, 1, 2, 3].map((i) => observedRow.reduce((s, v, j) => s + v * inv[j][i], 0));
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

const SAMPLED = [0, 699, 700, 1099, 1100, 1299, 1300, 1399, 1400, 1499, 1500, 1699, 1700, 1849, 1850, 1999];

test("(a) header/Pn label reflection: FIL/CYT/EXP, Pn variants, dup $PnN, name override", async ({ page }) => {
  await openHeadlessApp(page);
  // [caseId, genOpts, expected name, expected instrument, expected params]
  const cases: [string, GenOpts, string, string | null, string[]][] = [
    ["h-base", { exp: "Experiment 42" }, "Baseline Sample.fcs", "BD LSRFortessa (mock) gen4", PARAMS],
    ["h-pnlower", { pnStyle: "lower" }, "Baseline Sample.fcs", "BD LSRFortessa (mock) gen4", PARAMS],
    ["h-pnmixed", { pnStyle: "mixed" }, "Baseline Sample.fcs", "BD LSRFortessa (mock) gen4", PARAMS],
    ["h-filcytlower", { filKey: "$fil", cytKey: "$cyt", fil: "Lower Keys.fcs", cyt: "Cyt Lower" }, "Lower Keys.fcs", "Cyt Lower", PARAMS],
    ["h-duppn", { dupPn3: true }, "Baseline Sample.fcs", "BD LSRFortessa (mock) gen4", ["FSC-A", "SSC-A", "FITC-DUP", "PE-A", "APC-A", "BV605-A"]],
  ];
  const payload = cases.map(([id, opts]) => ({ id, bytes: generateFcs(opts).bytes }));
  const baselineBytes = generateFcs({}).bytes;

  const result = await e2e(
    page,
    async (app, arg) => {
      const flow = app.flow;
      const out: Record<string, unknown> = {};
      for (const { id, bytes } of arg as { id: string; bytes: number[] }[]) {
        app.mock.setFileBytes(`/mock/home/${id}.fcs`, bytes);
        const summary = await flow.importFcs(`/mock/home/${id}.fcs`, id);
        out[id] = {
          name: summary.name,
          instrument: summary.instrument ?? null,
          paramNames: summary.parameters.map((p: { name: string }) => p.name),
          eventCount: summary.eventCount,
          spillFound: summary.spillover !== null,
          refName: flow.buildFlowSampleRef(summary).name,
        };
      }
      return out;
    },
    payload,
  );

  for (const [id, , wantName, wantInstrument, wantParams] of cases) {
    const got = result[id] as {
      name: string;
      instrument: string | null;
      paramNames: string[];
      eventCount: number;
      spillFound: boolean;
      refName: string;
    };
    expect(got.eventCount, `${id} eventCount`).toBe(TOTAL);
    expect(got.name, `${id} summary name ($FIL reflected)`).toBe(wantName);
    expect(got.refName, `${id} sample-ref name`).toBe(wantName);
    expect(got.instrument, `${id} instrument ($CYT reflected)`).toBe(wantInstrument);
    expect(got.paramNames, `${id} parameter names ($PnN reflected)`).toEqual(wantParams);
    expect(got.spillFound, `${id} spillover still found`).toBe(true);
  }
  // $EXP is carried by neither reader's summary: with EXP present the
  // name above stayed $FIL (h-base), never the experiment string.
  expect((result["h-base"] as { name: string }).name).not.toBe("Experiment 42");

  // Name override wins over $FIL in both readers' contracts.
  const override = await e2e(
    page,
    async (app, bytes) => {
      const flow = app.flow;
      app.mock.setFileBytes("/mock/home/override.fcs", bytes);
      const summary = await flow.importFcs("/mock/home/override.fcs", "h-override", "Override Name");
      return { name: summary.name, refName: flow.buildFlowSampleRef(summary).name };
    },
    baselineBytes,
  );
  expect(override.name).toBe("Override Name");
  expect(override.refName).toBe("Override Name");
});

test("(a2) header edges asserted: padded $PnN, missing $PnN refused, $FIL trim/stem/escape", async ({ page }) => {
  await openHeadlessApp(page);
  // Sweep 137: these were import-only probes with NO outcome
  // assertion, and their divergence notes had gone stale — the
  // sweep-136 mock already trims keys (padded $P3N resolves), and
  // production truth is on record for the rest: a missing $PnN
  // refuses naming it (plane7 Rust pin), $FIL trims and empty/
  // absent falls back to the file stem, a doubled delimiter in a
  // value is a literal delimiter. The mock now mirrors all four,
  // so every outcome is asserted.
  // [caseId, genOpts, expected name (null = import refuses), params]
  const cases: [string, GenOpts, string | null, string[]][] = [
    ["d-padded-pn", { pnStyle: "padded3" }, "Baseline Sample.fcs", PARAMS],
    ["d-missing-pn6", { omitPnN: 6 }, null, []],
    ["d-missing-fil", { fil: null }, "d-missing-fil", PARAMS],
    ["d-padded-fil", { fil: "  Padded.fcs  " }, "Padded.fcs", PARAMS],
    ["d-empty-fil", { fil: "" }, "d-empty-fil", PARAMS],
    ["d-delim-fil", { fil: "a//b.fcs", filLast: true }, "a/b.fcs", PARAMS],
  ];
  const payload = cases.map(([id, opts]) => ({ id, bytes: generateFcs(opts).bytes }));
  const result = await e2e(
    page,
    async (app, arg) => {
      const flow = app.flow;
      const out: Record<string, unknown> = {};
      for (const { id, bytes } of arg as { id: string; bytes: number[] }[]) {
        app.mock.setFileBytes(`/mock/home/${id}.fcs`, bytes);
        try {
          const summary = await flow.importFcs(`/mock/home/${id}.fcs`, id);
          out[id] = {
            eventCount: summary.eventCount,
            name: summary.name,
            paramNames: summary.parameters.map((p: { name: string }) => p.name),
            error: null as string | null,
          };
        } catch (e) {
          out[id] = {
            eventCount: null as number | null,
            name: null as string | null,
            paramNames: [] as string[],
            error: e instanceof Error ? e.message : String(e),
          };
        }
      }
      return out;
    },
    payload,
  );
  for (const [id, , wantName, wantParams] of cases) {
    const got = result[id] as {
      eventCount: number | null;
      name: string | null;
      paramNames: string[];
      error: string | null;
    };
    if (wantName === null) {
      expect(got.error, `${id} must refuse naming the missing keyword`).toContain("$P6N");
      continue;
    }
    expect(got.error, `${id} must import`).toBeNull();
    expect(got.eventCount, `${id} eventCount`).toBe(TOTAL);
    expect(got.name, `${id} summary name`).toBe(wantName);
    expect(got.paramNames, `${id} parameter names`).toEqual(wantParams);
  }
});

test("(b) degenerate/identity compensation: named refusals, prior state intact, exact small matrices", async ({ page }) => {
  await openHeadlessApp(page);
  const { bytes, observedF32 } = generateFcs({});
  // NOTE: the shared fixture's flow surface exports applyCompensation
  // (which RETURNS the compensation state) but not get/clearCompensation,
  // and this lane does not edit shared driver files — so "prior state
  // intact" and "recompute from raw" are proven through apply return
  // values plus the readable columns, the same values the plot reads.
  const result = await e2e(
    page,
    async (app, byteArr) => {
      const flow = app.flow;
      const sampled = [0, 699, 700, 1099, 1100, 1299, 1300, 1399, 1400, 1499, 1500, 1699, 1700, 1849, 1850, 1999];
      const fluors = ["FITC-A", "PE-A", "APC-A", "BV605-A"];
      const identity4 = [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0, 0, 1],
      ];
      const perm4 = [
        [0, 1, 0, 0],
        [1, 0, 0, 0],
        [0, 0, 1, 0],
        [0, 0, 0, 1],
      ];
      const singular4 = [
        [1, 0.15, 0.02, 0.01],
        [1, 0.15, 0.02, 0.01],
        [0.01, 0.03, 1, 0.12],
        [0.02, 0.01, 0.05, 1],
      ];
      app.mock.setFileBytes("/mock/home/degen.fcs", byteArr);
      const summary = await flow.importFcs("/mock/home/degen.fcs", "degen-1");
      const paramNames = summary.parameters.map((p: { name: string }) => p.name);
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const columns: Float32Array[] = [];
      for (let i = 0; i < paramNames.length; i++) {
        const col = await invoke("flow_get_column", { sampleId: "degen-1", param: paramNames[i] });
        columns[i] = new Float32Array(col);
      }
      flow.loadSample("degen-1", columns, paramNames);
      const rawRows = sampled.map((e) => [columns[2][e], columns[3][e], columns[4][e], columns[5][e]]);
      const tryApply = (f: string[], m: number[][]) => {
        try {
          const state = flow.applyCompensation("degen-1", { fluorochromes: f, matrix: m, source: "manual" });
          return { ok: true, msg: "", applied: state.applied as boolean, inverse: state.inverse as number[][] };
        } catch (e) {
          return { ok: false, msg: e instanceof Error ? e.message : String(e), applied: null as boolean | null, inverse: [] as number[][] };
        }
      };
      const sampledRows = () => {
        const cols = paramNames.map((n: string) => flow.getColumn("degen-1", n));
        return sampled.map((e) => [cols[2][e], cols[3][e], cols[4][e], cols[5][e]]);
      };
      const maxDiffVsRaw = (rows: number[][], halveFitc: boolean) => {
        let m = 0;
        rows.forEach((r, ri) => r.forEach((v, ci) => {
          const want = halveFitc && ci === 0 ? rawRows[ri][ci] / 2 : rawRows[ri][ci];
          m = Math.max(m, Math.abs(v - want));
        }));
        return m;
      };

      // 1. Identity applies exactly (returned state + readable cols).
      const identTry = tryApply(fluors, identity4);
      const identDiff = maxDiffVsRaw(sampledRows(), false);
      let invErr = 0;
      identTry.inverse.forEach((row: number[], i: number) =>
        row.forEach((v: number, j: number) => {
          invErr = Math.max(invErr, Math.abs(v - (i === j ? 1 : 0)));
        }),
      );
      // 2. 1x1 [[2]] halves FITC-A: a non-identity prior state whose
      //    readability proves later refusals leave prior comp intact.
      const oneTry = tryApply(["FITC-A"], [[2]]);
      const oneRows = sampledRows();
      // 3. Singular / zero / unknown / empty: each refuses BY NAME.
      const singular = tryApply(fluors, singular4);
      const afterSingularDiff = maxDiffVsRaw(sampledRows(), true);
      const zeroTry = tryApply(["FITC-A", "PE-A"], [[0, 0], [0, 0]]);
      const unknownTry = tryApply(["NOPE-A"], [[1]]);
      const emptyTry = tryApply([], []);
      const afterRefusalsDiff = maxDiffVsRaw(sampledRows(), true);
      // 4. Identity re-apply recomputes from RAW (FITC back to raw,
      //    not raw/4 from stacking on the halved copy).
      const ident2Try = tryApply(fluors, identity4);
      const ident2Diff = maxDiffVsRaw(sampledRows(), false);
      // 5. Permutation swaps FITC/PE exactly.
      const permTry = tryApply(fluors, perm4);
      const permRows = sampledRows();
      // 6. File matrix: sampled rows vs test-side Laplace oracle.
      const fileTry = tryApply(summary.spillover.fluorochromes, summary.spillover.matrix);
      return {
        identTry: { ok: identTry.ok, msg: identTry.msg, applied: identTry.applied },
        identDiff,
        invErr,
        oneTry: { ok: oneTry.ok, msg: oneTry.msg, applied: oneTry.applied },
        oneRows,
        rawRows,
        singular: { ok: singular.ok, msg: singular.msg },
        afterSingularDiff,
        zeroTry: { ok: zeroTry.ok, msg: zeroTry.msg },
        unknownTry: { ok: unknownTry.ok, msg: unknownTry.msg },
        emptyTry: { ok: emptyTry.ok, msg: emptyTry.msg },
        afterRefusalsDiff,
        ident2Try: { ok: ident2Try.ok, msg: ident2Try.msg, applied: ident2Try.applied },
        ident2Diff,
        permTry: { ok: permTry.ok, msg: permTry.msg, applied: permTry.applied },
        permRows,
        fileTry: { ok: fileTry.ok, msg: fileTry.msg, applied: fileTry.applied },
        fileRows: sampledRows(),
      };
    },
    bytes,
  );

  expect(result.identTry.ok, `identity must apply: ${result.identTry.msg}`).toBe(true);
  expect(result.identTry.applied).toBe(true);
  expect(result.identDiff).toBe(0);
  expect(result.invErr).toBeLessThan(1e-12);
  expect(result.oneTry.ok, `1x1 must apply: ${result.oneTry.msg}`).toBe(true);
  expect(result.oneTry.applied).toBe(true);
  result.oneRows.forEach((row: number[], ri: number) => {
    expect(Math.abs(row[0] - result.rawRows[ri][0] / 2)).toBeLessThan(1e-9);
    expect(row[1]).toBe(result.rawRows[ri][1]);
    expect(row[3]).toBe(result.rawRows[ri][3]);
  });
  expect(result.singular.ok).toBe(false);
  expect(result.singular.msg).toMatch(/singular/);
  expect(result.afterSingularDiff, "singular refusal leaves prior 1x1 compensation readable").toBeLessThan(1e-9);
  expect(result.zeroTry.ok).toBe(false);
  expect(result.zeroTry.msg).toMatch(/singular/);
  expect(result.unknownTry.ok).toBe(false);
  expect(result.unknownTry.msg).toMatch(/not a parameter/);
  expect(result.emptyTry.ok).toBe(false);
  expect(result.emptyTry.msg).toMatch(/at least one fluorochrome/);
  expect(result.afterRefusalsDiff, "all refusals leave prior compensation intact").toBeLessThan(1e-9);
  expect(result.ident2Try.ok).toBe(true);
  expect(result.ident2Diff, "re-apply recomputes from raw, never stacks").toBe(0);
  expect(result.permTry.ok, `permutation must apply: ${result.permTry.msg}`).toBe(true);
  result.permRows.forEach((row: number[], ri: number) => {
    expect(row[0], `perm FITC=raw PE event ${SAMPLED[ri]}`).toBe(result.rawRows[ri][1]);
    expect(row[1], `perm PE=raw FITC event ${SAMPLED[ri]}`).toBe(result.rawRows[ri][0]);
    expect(row[2]).toBe(result.rawRows[ri][2]);
    expect(row[3]).toBe(result.rawRows[ri][3]);
  });
  expect(result.fileTry.ok, `file matrix must apply: ${result.fileTry.msg}`).toBe(true);
  expect(result.fileTry.applied).toBe(true);
  let maxOracleErr = 0;
  result.fileRows.forEach((row: number[], ri: number) => {
    const want = oracleCompensated(observedF32[SAMPLED[ri]]);
    row.forEach((v: number, ci: number) => {
      const err = Math.abs(v - want[ci]);
      maxOracleErr = Math.max(maxOracleErr, err);
      expect(err, `file-comp event ${SAMPLED[ri]} fluor ${ci}`).toBeLessThan(0.02 + 1e-4 * Math.abs(want[ci]));
    });
  });
  console.log(`comp4 degenerate: max|file-comp oracle err|=${maxOracleErr}`);
});

test("(c) 7-level hierarchy + wide fan-out + %Total chain export (oracle-checked)", async ({ page }) => {
  await openHeadlessApp(page);
  const { bytes, observedF32 } = generateFcs({});

  const result = await e2e(
    page,
    async (app, byteArr) => {
      const flow = app.flow;
      app.mock.setFileBytes("/mock/home/runtime-gen-comp4.fcs", byteArr);
      const summary = await flow.importFcs("/mock/home/runtime-gen-comp4.fcs", "deep-1");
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
      // Depth 7 chain + wide fan-out (6 root children, 4 FITC+ children).
      // Listed child-first on purpose: resolution is order-independent.
      const populations = [
        { id: "deep7", name: "DEEP7", parentId: "fsclo", predicate: { kind: "boolean", op: "and", populationIds: ["fitc", "bv"] } },
        { id: "fsclo", name: "QUAD-FSClo", parentId: "quad", predicate: { kind: "range", param: "FSC-A", max: 20000 } },
        { id: "quad", name: "QUAD+", parentId: "tp", predicate: { kind: "range", param: "BV605-A", min: 1000 } },
        { id: "tpbvneg", name: "TP-BVneg", parentId: "tp", predicate: { kind: "range", param: "BV605-A", max: 1000 } },
        { id: "tp", name: "FITC+PE+APC+", parentId: "dp", predicate: { kind: "range", param: "APC-A", min: 1000 } },
        { id: "fitcandapc", name: "FITC-AND-APC", parentId: "fitc", predicate: { kind: "boolean", op: "and", populationIds: ["fitc", "apc"] } },
        { id: "fitcnotpe", name: "FITC-NOTPE", parentId: "fitc", predicate: { kind: "boolean", op: "not", populationIds: ["pe"] } },
        { id: "fitconly", name: "FITC-only", parentId: "fitc", predicate: { kind: "range", param: "PE-A", max: 1000 } },
        { id: "dp", name: "FITC+PE+", parentId: "fitc", predicate: { kind: "range", param: "PE-A", min: 1000 } },
        { id: "anyf", name: "ANYFLUOR", parentId: "all", predicate: { kind: "boolean", op: "or", populationIds: ["fitc", "bv"] } },
        { id: "notfitc", name: "NOT-FITC", parentId: "all", predicate: { kind: "boolean", op: "not", populationIds: ["fitc"] } },
        { id: "bv", name: "BV605+", parentId: "all", predicate: { kind: "range", param: "BV605-A", min: 1000 } },
        { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
        { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
        { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
        { id: "all", name: "All events", parentId: null },
      ];
      const cols = paramNames.map((n: string) => flow.getColumn("deep-1", n));
      const indices = flow.resolvePopulationIndices(cols, paramNames, populations);
      const stats = flow.computePopulationStats(cols, paramNames, populations, indices);
      const table = flow.buildPopulationStatsTable(stats, paramNames);
      const csv = [table.columns.join(","), ...table.rows.map((r: (string | null)[]) => r.join(","))].join("\n");
      await app.native.writeFile("/mock/home/population-stats-deep7.csv", csv);
      const byName = Object.fromEntries(stats.map((s: { name: string }) => [s.name, s]));
      const gatingMl = flow.exportGatingMl({ ...ref, gating: { populations } });
      const quadBv = byName["QUAD+"].params.find((p: { param: string }) => p.param === "BV605-A");
      const rowOf = (name: string) => table.rows.find((r: (string | null)[]) => r[0] === name);
      return {
        compApplied: comp.applied,
        freq: Object.fromEntries(
          stats.map((s: { name: string; count: number; pctParent: number; pctGrandparent: number; pctTotal: number }) => [
            s.name,
            [s.count, s.pctParent, s.pctGrandparent, s.pctTotal],
          ]),
        ),
        quadBv: { median: quadBv.median, p25: quadBv.p25, mean: quadBv.mean, count: quadBv.count },
        headers: table.columns,
        quadRow: rowOf("QUAD+")!,
        deep7Row: rowOf("DEEP7")!,
        gatingMlHasDeep7: gatingMl.includes("DEEP7"),
        gatingMlHasQuad: gatingMl.includes("QUAD+"),
        files: app.mock.listFiles(),
        sampledComp: [1850, 1999].map((e) => [cols[2][e], cols[3][e], cols[4][e], cols[5][e]]),
      };
    },
    bytes,
  );

  expect(result.compApplied).toBe(true);
  const wantFreq: Record<string, [number, number, number, number]> = {
    "All events": [2000, 100, 100, 100],
    "FITC+": [900, 45, 45, 45],
    "PE+": [700, 35, 35, 35],
    "APC+": [400, 20, 20, 20],
    "BV605+": [250, 12.5, 12.5, 12.5],
    "NOT-FITC": [1100, 55, 55, 55],
    ANYFLUOR: [1000, 50, 50, 50],
    "FITC+PE+": [500, 55.55555555555556, 25, 25],
    "FITC-only": [400, 44.44444444444444, 20, 20],
    "FITC-NOTPE": [400, 44.44444444444444, 20, 20],
    "FITC-AND-APC": [300, 33.333333333333336, 15, 15],
    "FITC+PE+APC+": [300, 60, 33.333333333333336, 15],
    "QUAD+": [150, 50, 30, 7.5],
    "TP-BVneg": [150, 50, 30, 7.5],
    "QUAD-FSClo": [150, 100, 50, 7.5],
    DEEP7: [150, 100, 100, 7.5],
  };
  for (const [name, want] of Object.entries(wantFreq)) {
    const got = result.freq[name] as number[];
    expect(got[0], `${name} count`).toBe(want[0]);
    expect(Math.abs(got[1] - want[1]), `${name} %Parent`).toBeLessThan(1e-9);
    expect(Math.abs(got[2] - want[2]), `${name} %Grandparent`).toBeLessThan(1e-9);
    expect(Math.abs(got[3] - want[3]), `${name} %Total`).toBeLessThan(1e-9);
  }
  // Partitions at every level + wide fan-out complements + boolean twin.
  expect(result.freq["FITC+"][0] + result.freq["NOT-FITC"][0]).toBe(2000);
  expect(result.freq["FITC-only"][0] + result.freq["FITC+PE+"][0]).toBe(result.freq["FITC+"][0]);
  expect(result.freq["QUAD+"][0] + result.freq["TP-BVneg"][0]).toBe(result.freq["FITC+PE+APC+"][0]);
  expect(result.freq["FITC-NOTPE"][0]).toBe(result.freq["FITC-only"][0]);
  // %Total chain oracle (sweep 137): the product of the RETURNED
  // %Parent values down the chain reconstructs the returned
  // %Total. The old form multiplied count ratios — an algebra
  // identity on counts already asserted exactly above (the same
  // vacuity sweep 136 removed from comp3, reintroduced here).
  const chain =
    (result.freq["QUAD+"][1] / 100) *
    (result.freq["FITC+PE+APC+"][1] / 100) *
    (result.freq["FITC+PE+"][1] / 100) *
    (result.freq["FITC+"][1] / 100);
  expect(Math.abs(chain - result.freq["QUAD+"][3] / 100)).toBeLessThan(1e-12);
  expect(Math.abs(chain - 0.075)).toBeLessThan(1e-12);

  // Independent QUAD BV605-A oracle stats from Laplace-compensated rows.
  const compRows = observedF32.map((row) => oracleCompensated(row));
  const quadBvVals = compRows
    .filter((r) => r[0] >= 1000 && r[1] >= 1000 && r[2] >= 1000 && r[3] >= 1000)
    .map((r) => r[3]);
  expect(quadBvVals.length).toBe(150);
  expect(result.quadBv.count).toBe(150);
  let maxStatErr = 0;
  const statChecks: [string, number, number][] = [
    ["median", medianOf(quadBvVals), result.quadBv.median],
    ["p25", quantileOf(quadBvVals, 0.25), result.quadBv.p25],
    ["mean", meanOf(quadBvVals), result.quadBv.mean],
  ];
  for (const [label, want, gotVal] of statChecks) {
    maxStatErr = Math.max(maxStatErr, Math.abs(gotVal - want));
    expect(Math.abs(gotVal - want), `QUAD BV605-A ${label} got ${gotVal} want ${want}`).toBeLessThan(0.02 + 1e-4 * Math.abs(want));
  }
  console.log(`comp4 deep7: max|stat-oracle err|=${maxStatErr}`);

  // Exported cells by header name (6-significant-figure formatting).
  const pctParentCol = result.headers.indexOf("% Parent");
  const pctTotalCol = result.headers.indexOf("% Total");
  const eventsCol = result.headers.indexOf("Events");
  expect(result.quadRow[pctTotalCol]).toBe("7.5");
  expect(result.quadRow[pctParentCol]).toBe("50");
  expect(result.deep7Row[pctTotalCol]).toBe("7.5");
  expect(result.deep7Row[eventsCol]).toBe("150");
  expect(result.gatingMlHasDeep7).toBe(true);
  expect(result.gatingMlHasQuad).toBe(true);
  expect(result.files).toEqual(expect.arrayContaining(["/mock/home/population-stats-deep7.csv"]));
  [1850, 1999].forEach((e, r) => {
    const want = oracleCompensated(observedF32[e]);
    result.sampledComp[r].forEach((gotVal: number, i: number) => {
      expect(Math.abs(gotVal - want[i]), `QUAD event ${e} fluor ${i}`).toBeLessThan(0.02 + 1e-4 * Math.abs(want[i]));
    });
  });
});

test("(d) boolean-arity resolver refusals: NOT/AND/OR arity, duplicate and unknown operands", async ({ page }) => {
  await openHeadlessApp(page);
  // Sweep 137: Round 25 taught resolvePopulationIndices to refuse
  // bad boolean arity by name (production callers reach it without
  // validateGatingTree; base was a raw TypeError for NOT-over-empty
  // and silent degeneration otherwise) — but no spec or pin
  // anywhere exercised a single refusal, so the fix could regress
  // invisibly. Every bad shape is asserted here by message, with
  // valid NOT/AND controls resolving to exact counts.
  const result = await e2e(page, async (app) => {
    const flow = app.flow;
    const columns = [new Float32Array([2000, 2000, 100, 100]), new Float32Array([2000, 100, 2000, 100])];
    const paramNames = ["FITC-A", "PE-A"];
    const base = [
      { id: "all", name: "All events", parentId: null },
      { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
      { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
    ];
    const attempt = (op: string, populationIds: string[]) => {
      try {
        const indices = flow.resolvePopulationIndices(columns, paramNames, [
          ...base,
          { id: "bad", name: "BAD", parentId: "all", predicate: { kind: "boolean", op, populationIds } },
        ]);
        return { count: indices.get("bad")!.length, error: null as string | null };
      } catch (e) {
        return { count: null as number | null, error: e instanceof Error ? e.message : String(e) };
      }
    };
    return {
      notEmpty: attempt("not", []),
      notTwo: attempt("not", ["fitc", "pe"]),
      andOne: attempt("and", ["fitc"]),
      orEmpty: attempt("or", []),
      andDuplicate: attempt("and", ["fitc", "fitc"]),
      andUnknown: attempt("and", ["fitc", "nope"]),
      notValid: attempt("not", ["pe"]),
      andValid: attempt("and", ["fitc", "pe"]),
    };
  });
  expect(result.notEmpty.error).toContain("uses NOT over 0 populations — NOT takes exactly one");
  expect(result.notTwo.error).toContain("uses NOT over 2 populations — NOT takes exactly one");
  expect(result.andOne.error).toContain("uses AND over 1 populations — AND / OR need at least two");
  expect(result.orEmpty.error).toContain("uses OR over 0 populations — AND / OR need at least two");
  expect(result.andDuplicate.error).toContain("repeats a boolean operand");
  expect(result.andUnknown.error).toContain('references unknown population "nope"');
  expect(result.notValid).toEqual({ count: 2, error: null });
  expect(result.andValid).toEqual({ count: 1, error: null });
});
