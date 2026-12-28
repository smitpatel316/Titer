// Pure ELISA 4PL standard-curve fitter (Levenberg-Marquardt), back-calculation
// recovery QC, LLOQ/ULOQ bounds, and unknown sample interpolation (Roadmap S2-8).
//
// Model: y(x) = d + (a - d) / (1 + (x / c)^b)
//   For b > 0: a = zero-concentration asymptote, d = infinite-concentration
//   asymptote. For b < 0 the roles swap (a = infinite, d = zero); the
//   parameterization is redundant ((a,d,b) == (d,a,-b) for x > 0), so a
//   decreasing (competitive) curve is normally fit with b > 0 and a > d.
//   c = EC50 (> 0), b = Hill slope. Zero external dependencies.
import type { TableData } from "../store/types";

export interface ElisaStandardPoint {
  concentration: number;
  signals: readonly number[];
}

export interface ElisaUnknownInput {
  sample: string;
  group: string;
  signals: readonly number[];
  dilutionFactor?: number;
}

export interface ElisaStandardQcRow {
  concentration: number;
  meanSignal: number;
  cvPct: number | null;
  backCalcConc: number | null;
  recoveryPct: number | null;
  pass: boolean;
}

export type ElisaUnknownStatus =
  | "in-range"
  | "below-lloq"
  | "above-uloq"
  | "out-of-asymptote"
  | "no-valid-range";

export interface ElisaUnknownResult {
  sample: string;
  group: string;
  meanSignal: number;
  rawConc: number | null;
  dilutedConc: number | null;
  status: ElisaUnknownStatus;
}

export interface ElisaCurveParams {
  a: number;
  b: number;
  c: number;
  d: number;
}

export interface ElisaCurveResult {
  params: ElisaCurveParams;
  rSquared: number;
  lloq: number | null;
  uloq: number | null;
  standards: ElisaStandardQcRow[];
  unknowns: ElisaUnknownResult[];
  table: TableData;
  warnings: string[];
}

const eval4pl = (x: number, p: ElisaCurveParams): number => {
  // Limit as x -> 0 is a for b > 0 but d for b < 0 ((x/c)^b -> inf);
  // returning a unconditionally made the b < 0 model discontinuous at
  // the zero standard, which the optimizer could exploit.
  if (x <= 0) return p.b >= 0 ? p.a : p.d;
  const ratio = Math.pow(x / p.c, p.b);
  if (!Number.isFinite(ratio)) return p.b >= 0 ? p.d : p.a;
  return p.d + (p.a - p.d) / (1 + ratio);
};

const invert4pl = (y: number, p: ElisaCurveParams): number | null => {
  const lo = Math.min(p.a, p.d);
  const hi = Math.max(p.a, p.d);
  if (!Number.isFinite(y) || y <= lo || y >= hi) return null;
  const denom = y - p.d;
  if (denom === 0) return null;
  const inner = (p.a - p.d) / denom - 1;
  if (!(inner > 0) || p.b === 0) return null;
  const conc = p.c * Math.pow(inner, 1 / p.b);
  return Number.isFinite(conc) && conc > 0 ? conc : null;
};

/** Solve a small 4×4 linear system Ax = b via Gaussian elimination with partial pivoting. */
function solve4x4(A: number[][], b: number[]): number[] | null {
  const n = 4;
  const m = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(m[pivot]![col]!) < 1e-18) return null;
    if (pivot !== col) {
      const tmp = m[col]!;
      m[col] = m[pivot]!;
      m[pivot] = tmp;
    }
    const pv = m[col]![col]!;
    for (let r = col + 1; r < n; r++) {
      const factor = m[r]![col]! / pv;
      for (let c = col; c <= n; c++) {
        m[r]![c] = m[r]![c]! - factor * m[col]![c]!;
      }
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = m[i]![n]!;
    for (let j = i + 1; j < n; j++) sum -= m[i]![j]! * x[j]!;
    x[i] = sum / m[i]![i]!;
  }
  return x.every(Number.isFinite) ? x : null;
}

function fit4plLm(
  xs: readonly number[],
  ys: readonly number[],
  init: ElisaCurveParams,
): { params: ElisaCurveParams; sse: number } {
  // Parameterize c in log-space (logC = ln(c)) so EC50 stays strictly positive.
  let theta = [init.a, init.b, Math.log(Math.max(1e-12, init.c)), init.d];
  const toParams = (t: number[]): ElisaCurveParams => ({
    a: t[0]!,
    b: t[1]!,
    c: Math.exp(Math.max(-30, Math.min(30, t[2]!))),
    d: t[3]!,
  });
  const sseOf = (t: number[]): number => {
    const p = toParams(t);
    let s = 0;
    for (let i = 0; i < xs.length; i++) {
      const err = ys[i]! - eval4pl(xs[i]!, p);
      s += err * err;
    }
    return s;
  };

  let curSse = sseOf(theta);
  let lambda = 1e-3;
  const n = xs.length;

  for (let iter = 0; iter < 150; iter++) {
    const p0 = toParams(theta);
    const r = ys.map((y, i) => y - eval4pl(xs[i]!, p0));
    // Finite-difference Jacobian J (n × 4)
    const JtJ = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    const Jtr = [0, 0, 0, 0];
    const J: number[][] = Array.from({ length: n }, () => [0, 0, 0, 0]);

    for (let j = 0; j < 4; j++) {
      const eps = Math.max(1e-6, Math.abs(theta[j]!) * 1e-6);
      const tPlus = [...theta];
      tPlus[j] = tPlus[j]! + eps;
      const pPlus = toParams(tPlus);
      for (let i = 0; i < n; i++) {
        J[i]![j] = (eval4pl(xs[i]!, pPlus) - eval4pl(xs[i]!, p0)) / eps;
      }
    }

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) {
        Jtr[j] = Jtr[j]! + J[i]![j]! * r[i]!;
        for (let k = 0; k < 4; k++) {
          JtJ[j]![k] = JtJ[j]![k]! + J[i]![j]! * J[i]![k]!;
        }
      }
    }

    const damped = JtJ.map((row, j) =>
      row.map((val, k) => (j === k ? val + lambda * Math.max(val, 1e-6) : val)),
    );
    const step = solve4x4(damped, Jtr);
    if (!step) break;

    const cand = theta.map((v, j) => v + step[j]!);
    const candSse = sseOf(cand);
    if (Number.isFinite(candSse) && candSse < curSse) {
      const improvement = curSse - candSse;
      theta = cand;
      curSse = candSse;
      lambda = Math.max(1e-12, lambda / 5);
      if (improvement <= 1e-15 * Math.max(1, curSse)) break;
    } else {
      lambda = Math.min(1e12, lambda * 10);
      if (lambda >= 1e12) break;
    }
  }

  return { params: toParams(theta), sse: curSse };
}

function meanAndCv(vals: readonly number[]): { mean: number; cvPct: number | null } | null {
  const clean = vals.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (clean.length === 0) return null;
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  if (clean.length < 2 || mean === 0) return { mean, cvPct: null };
  const ss = clean.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  const sd = Math.sqrt(ss / (clean.length - 1));
  return { mean, cvPct: (sd / Math.abs(mean)) * 100 };
}

export function fitAndInterpolateElisa4pl(
  standards: readonly ElisaStandardPoint[],
  unknowns: readonly ElisaUnknownInput[] = [],
  opts?: { recoveryMinPct?: number; recoveryMaxPct?: number },
): ElisaCurveResult | { error: string } {
  const recMin = opts?.recoveryMinPct ?? 80;
  const recMax = opts?.recoveryMaxPct ?? 120;
  if (!Number.isFinite(recMin) || !Number.isFinite(recMax) || recMin < 0 || recMax < recMin) {
    return { error: `Invalid recovery QC window [${recMin}, ${recMax}]%.` };
  }

  const parsedStd: { conc: number; mean: number; cvPct: number | null }[] = [];
  const xs: number[] = [];
  const ys: number[] = [];

  for (const pt of standards) {
    if (!Number.isFinite(pt.concentration) || pt.concentration < 0) {
      return { error: `Invalid standard concentration (${pt.concentration}); must be >= 0.` };
    }
    const st = meanAndCv(pt.signals);
    if (!st) {
      return { error: `Standard at concentration ${pt.concentration} has no finite signal values.` };
    }
    parsedStd.push({ conc: pt.concentration, mean: st.mean, cvPct: st.cvPct });
    for (const s of pt.signals) {
      if (Number.isFinite(s)) {
        xs.push(pt.concentration);
        ys.push(s);
      }
    }
  }

  const distinctConcs = new Set(parsedStd.map((p) => p.conc));
  const positiveConcs = [...distinctConcs].filter((c) => c > 0).sort((a, b) => a - b);
  if (distinctConcs.size < 4 || positiveConcs.length < 3) {
    return {
      error: "At least 4 distinct standard concentrations (including >= 3 strictly positive) are required for 4PL fitting.",
    };
  }

  parsedStd.sort((a, b) => a.conc - b.conc);
  const yLow = parsedStd[0]!.mean;
  const yHigh = parsedStd[parsedStd.length - 1]!.mean;
  const cMid = positiveConcs[Math.floor(positiveConcs.length / 2)]!;
  const ySpan = Math.max(1e-6, Math.abs(yHigh - yLow));

  const starts: ElisaCurveParams[] = [
    { a: yLow, b: 1, c: cMid, d: yHigh },
    { a: yLow, b: -1, c: cMid, d: yHigh },
    { a: yLow, b: 1.5, c: positiveConcs[Math.max(0, Math.floor(positiveConcs.length / 3))]!, d: yHigh + ySpan * 0.05 },
    { a: yLow, b: -1.5, c: positiveConcs[Math.min(positiveConcs.length - 1, Math.floor((2 * positiveConcs.length) / 3))]!, d: yHigh },
  ];

  let best = fit4plLm(xs, ys, starts[0]!);
  for (let i = 1; i < starts.length; i++) {
    const cand = fit4plLm(xs, ys, starts[i]!);
    if (cand.sse < best.sse) best = cand;
  }

  const yMean = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sst = ys.reduce((acc, y) => acc + (y - yMean) ** 2, 0);
  const rSquared = sst > 0 ? Math.max(0, 1 - best.sse / sst) : 1;

  const warnings: string[] = [];
  const stdRows: ElisaStandardQcRow[] = parsedStd.map((pt) => {
    if (pt.conc === 0) {
      return {
        concentration: 0,
        meanSignal: pt.mean,
        cvPct: pt.cvPct,
        backCalcConc: null,
        recoveryPct: null,
        pass: true,
      };
    }
    const backCalc = invert4pl(pt.mean, best.params);
    const recoveryPct = backCalc !== null ? (backCalc / pt.conc) * 100 : null;
    const pass = recoveryPct !== null && recoveryPct >= recMin && recoveryPct <= recMax;
    if (!pass) {
      warnings.push(
        `Standard ${pt.conc} failed recovery QC (${recoveryPct !== null ? `${recoveryPct.toFixed(1)}%` : "uninvertible"}).`,
      );
    }
    return {
      concentration: pt.conc,
      meanSignal: pt.mean,
      cvPct: pt.cvPct,
      backCalcConc: backCalc,
      recoveryPct,
      pass,
    };
  });

  // LLOQ/ULOQ = longest CONTIGUOUS run of passing positive standards
  // (earliest on ties). Min/max over all passing standards would claim
  // a quantification range spanning a failed intermediate standard.
  const posRows = stdRows.filter((r) => r.concentration > 0);
  let bestStart = -1;
  let bestLen = 0;
  let runStart = -1;
  for (let i = 0; i <= posRows.length; i++) {
    if (i < posRows.length && posRows[i]!.pass) {
      if (runStart < 0) runStart = i;
    } else {
      if (runStart >= 0 && i - runStart > bestLen) {
        bestStart = runStart;
        bestLen = i - runStart;
      }
      runStart = -1;
    }
  }
  const lloq = bestLen > 0 ? posRows[bestStart]!.concentration : null;
  const uloq = bestLen > 0 ? posRows[bestStart + bestLen - 1]!.concentration : null;
  if (lloq === null || uloq === null) {
    warnings.push(
      "No standard passed recovery QC, so there is no valid quantification range (LLOQ/ULOQ undefined); unknown concentrations are not reportable as in-range.",
    );
  }
  for (const u of unknowns) {
    if (
      u.dilutionFactor !== undefined &&
      (!Number.isFinite(u.dilutionFactor) || u.dilutionFactor <= 0)
    ) {
      return {
        error: `Unknown "${u.sample}" has invalid dilution factor (${u.dilutionFactor}); must be finite and > 0.`,
      };
    }
  }

  const unknownResults: ElisaUnknownResult[] = unknowns.map((u) => {
    const st = meanAndCv(u.signals);
    const meanSignal = st?.mean ?? NaN;
    const dilution = u.dilutionFactor ?? 1;
    const rawConc = Number.isFinite(meanSignal) ? invert4pl(meanSignal, best.params) : null;
    if (rawConc === null) {
      return {
        sample: u.sample,
        group: u.group,
        meanSignal,
        rawConc: null,
        dilutedConc: null,
        status: "out-of-asymptote",
      };
    }
    const dilutedConc = rawConc * dilution;
    let status: ElisaUnknownStatus = "in-range";
    if (lloq === null || uloq === null) status = "no-valid-range";
    else if (rawConc < lloq) status = "below-lloq";
    else if (rawConc > uloq) status = "above-uloq";
    return {
      sample: u.sample,
      group: u.group,
      meanSignal,
      rawConc,
      dilutedConc,
      status,
    };
  });

  const groups: string[] = [];
  const byGroup = new Map<string, (string | null)[]>();
  for (const u of unknownResults) {
    if (!byGroup.has(u.group)) {
      byGroup.set(u.group, []);
      groups.push(u.group);
    }
    // Significant figures, not fixed decimals: toFixed(4) would export a
    // small-but-real concentration (e.g. 4e-5) as "0.0000".
    byGroup
      .get(u.group)!
      .push(
        // Sweep 179 A6: a no-valid-range concentration (failed-QC
        // curve) must not export as an ordinary result; the table
        // cell is blank. Below/above-range values keep their number
        // (the dialog badges them; sweep 176 B7).
        u.dilutedConc !== null && u.status !== "no-valid-range"
          ? String(Number(u.dilutedConc.toPrecision(6)))
          : null,
      );
  }
  const maxRows = groups.length > 0 ? Math.max(...groups.map((g) => byGroup.get(g)!.length)) : 0;
  const rows: (string | null)[][] = Array.from({ length: maxRows }, (_, r) => [
    String(r + 1),
    ...groups.map((g) => byGroup.get(g)![r] ?? null),
  ]);

  return {
    params: best.params,
    rSquared,
    lloq,
    uloq,
    standards: stdRows,
    unknowns: unknownResults,
    table: { columns: ["Title", ...groups], rows },
    warnings,
  };
}
