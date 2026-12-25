// Pure Non-Compartmental Pharmacokinetics (NCA) engine (Roadmap S2-4).
//
// Implements FDA/Phoenix WinNonlin-style linear and linear-up/log-down
// trapezoidal AUC/AUMC, automatic terminal elimination rate (lambda_z)
// selection maximizing adjusted R² (with larger-k tie-breaker within 1e-4),
// half-life, extrapolation, MRT, CL/F, Vz/F, and IV bolus C0 / Vss.
// Zero external dependencies.

export interface NcaOptions {
  /** Administered dose (same mass unit as concentration * volume). */
  dose?: number;
  /** Route of administration (default: "extravascular"). */
  route?: "extravascular" | "iv-bolus";
  /** Trapezoidal integration rule (default: "linear-up-log-down"). */
  aucMethod?: "linear-up-log-down" | "linear";
  /** Force exact number of terminal points (>= 3) instead of auto-selection. */
  terminalPoints?: number;
  /** How to treat below-limit-of-quantification zero concentrations. */
  blqHandling?: "zero" | "omit";
}

export interface NcaResult {
  cmax: number;
  tmax: number;
  clast: number;
  tlast: number;
  c0?: number;
  aucLast: number;
  aumcLast: number;
  lambdaZ: number;
  r2: number;
  adjR2: number;
  terminalCount: number;
  halfLife: number;
  aucInfObs: number;
  aucInfPred: number;
  pctExtrapObs: number;
  mrtLast: number;
  mrtInf: number;
  clObs?: number;
  vzObs?: number;
  vssObs?: number;
  notes: string[];
}

interface OlsFit {
  slope: number;
  intercept: number;
  r2: number;
  adjR2: number;
}

function fitOls(xs: readonly number[], ys: readonly number[]): OlsFit | null {
  const n = xs.length;
  if (n < 3) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i]!;
    my += ys[i]!;
  }
  mx /= n;
  my /= n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = ys[i]! - (intercept + slope * xs[i]!);
    sse += err * err;
  }
  const r2 = syy === 0 ? 1 : Math.max(0, Math.min(1, 1 - sse / syy));
  const adjR2 = n > 2 ? 1 - ((1 - r2) * (n - 1)) / (n - 2) : r2;
  return { slope, intercept, r2, adjR2 };
}

function trapSegment(
  t1: number,
  c1: number,
  t2: number,
  c2: number,
  method: "linear-up-log-down" | "linear",
): { dAuc: number; dAumc: number } {
  const dt = t2 - t1;
  if (method === "linear-up-log-down" && c2 < c1 && c1 > 0 && c2 > 0) {
    const lnRatio = Math.log(c1 / c2);
    if (lnRatio > 1e-12) {
      const dAuc = ((c1 - c2) / lnRatio) * dt;
      const dAumc =
        ((t1 * c1 - t2 * c2) / lnRatio) * dt + ((c1 - c2) / (lnRatio * lnRatio)) * dt * dt;
      return { dAuc, dAumc };
    }
  }
  return {
    dAuc: 0.5 * (c1 + c2) * dt,
    dAumc: 0.5 * (t1 * c1 + t2 * c2) * dt,
  };
}

/** Run Non-Compartmental PK analysis on a single time-concentration profile. */
export function runNcaPk(
  times: readonly number[],
  concs: readonly number[],
  opts?: NcaOptions,
): NcaResult | { error: string } {
  if (times.length !== concs.length) {
    return { error: "Times and concentrations must have the same length." };
  }
  if (times.length < 3) {
    return { error: "NCA requires at least 3 time-concentration points." };
  }

  const route = opts?.route ?? "extravascular";
  const aucMethod = opts?.aucMethod ?? "linear-up-log-down";
  const blqHandling = opts?.blqHandling ?? "zero";
  if (route !== "extravascular" && route !== "iv-bolus") {
    return { error: `Unknown route "${String(route)}".` };
  }
  if (aucMethod !== "linear-up-log-down" && aucMethod !== "linear") {
    return { error: `Unknown aucMethod "${String(aucMethod)}".` };
  }
  if (blqHandling !== "zero" && blqHandling !== "omit") {
    return { error: `Unknown blqHandling "${String(blqHandling)}".` };
  }
  if (
    opts?.terminalPoints !== undefined &&
    (!Number.isFinite(opts.terminalPoints) || !Number.isInteger(opts.terminalPoints))
  ) {
    return { error: "terminalPoints must be a finite integer." };
  }
  if (opts?.dose !== undefined && (!Number.isFinite(opts.dose) || opts.dose <= 0)) {
    return { error: "dose must be finite and > 0 when provided." };
  }
  const notes: string[] = [];

  // Position-aware BLQ handling (sweep 173): a zero before the first
  // positive concentration is a pre-dose/baseline zero and is kept as
  // zero even under "omit" (dropping it shifted the AUC start); a zero
  // after the last positive is trailing BLQ and is dropped under
  // "omit"; an embedded zero between positives is dropped under
  // "omit" only with a note, because the trapezoid then bridges it.
  let firstPos = -1;
  let lastPosRaw = -1;
  for (let i = 0; i < concs.length; i++) {
    if (Number.isFinite(concs[i]!) && concs[i]! > 0) {
      if (firstPos < 0) firstPos = i;
      lastPosRaw = i;
    }
  }
  const t: number[] = [];
  const c: number[] = [];
  let embeddedBlq = 0;
  for (let i = 0; i < times.length; i++) {
    const ti = times[i]!;
    const ci = concs[i]!;
    if (!Number.isFinite(ti) || ti < 0) {
      return { error: `Invalid time at index ${i}: must be finite and >= 0.` };
    }
    if (!Number.isFinite(ci) || ci < 0) {
      return { error: `Invalid concentration at index ${i}: must be finite and >= 0.` };
    }
    if (i > 0 && ti <= times[i - 1]!) {
      return { error: "Times must be strictly increasing." };
    }
    if (blqHandling === "omit" && ci === 0 && firstPos >= 0 && i > firstPos) {
      if (i < lastPosRaw) embeddedBlq++;
      continue;
    }
    if (ci === 0 && firstPos >= 0 && i > firstPos && i < lastPosRaw && blqHandling === "zero") {
      embeddedBlq++;
    }
    t.push(ti);
    c.push(ci);
  }
  if (embeddedBlq > 0) {
    notes.push(
      blqHandling === "omit"
        ? `${embeddedBlq} embedded BLQ zero(s) between positive concentrations were omitted; the trapezoid bridges across them.`
        : `${embeddedBlq} embedded BLQ zero(s) between positive concentrations were treated as zero.`,
    );
  }

  if (t.length < 3) {
    return { error: "At least 3 quantifiable points remain after BLQ handling." };
  }

  let cmax = -Infinity;
  let tmaxIdx = 0;
  let lastPosIdx = -1;
  for (let i = 0; i < t.length; i++) {
    if (c[i]! > cmax) {
      cmax = c[i]!;
      tmaxIdx = i;
    }
    if (c[i]! > 0) lastPosIdx = i;
  }
  if (lastPosIdx < 0 || cmax <= 0) {
    return { error: "Profile has no positive concentrations." };
  }

  const tmax = t[tmaxIdx]!;
  const tlast = t[lastPosIdx]!;
  const clast = c[lastPosIdx]!;

  // Terminal phase candidate indices: positive points strictly after Tmax
  // (or including Tmax for IV bolus).
  const startMinIdx = route === "iv-bolus" ? tmaxIdx : tmaxIdx + 1;
  const termIndices: number[] = [];
  for (let i = startMinIdx; i <= lastPosIdx; i++) {
    if (c[i]! > 0) termIndices.push(i);
  }

  if (termIndices.length < 3) {
    return { error: "At least 3 positive terminal-phase points are required to estimate lambda_z." };
  }

  let bestFit: { fit: OlsFit; k: number } | null = null;
  if (opts?.terminalPoints !== undefined) {
    const k = opts.terminalPoints;
    if (k < 3 || k > termIndices.length) {
      return { error: `terminalPoints (${k}) must be between 3 and ${termIndices.length}.` };
    }
    const subset = termIndices.slice(-k);
    const fit = fitOls(
      subset.map((i) => t[i]!),
      subset.map((i) => Math.log(c[i]!)),
    );
    if (!fit || fit.slope >= 0) {
      return { error: "Terminal slope is non-negative; cannot compute elimination rate lambda_z." };
    }
    bestFit = { fit, k };
  } else {
    // Sweep 173: track the maximum adjusted R² first, then choose the
    // largest k within 1e-4 OF THAT MAXIMUM. Comparing each candidate
    // to the running pick let a slow drift (each step < 1e-4) walk the
    // selection arbitrarily far below the maximum.
    const candidates: { fit: OlsFit; k: number }[] = [];
    for (let k = 3; k <= termIndices.length; k++) {
      const subset = termIndices.slice(-k);
      const fit = fitOls(
        subset.map((i) => t[i]!),
        subset.map((i) => Math.log(c[i]!)),
      );
      if (!fit || fit.slope >= 0) continue;
      candidates.push({ fit, k });
    }
    if (candidates.length > 0) {
      const maxAdjR2 = Math.max(...candidates.map((cand) => cand.fit.adjR2));
      bestFit = candidates
        .filter((cand) => cand.fit.adjR2 >= maxAdjR2 - 1e-4)
        .reduce((a, b) => (b.k > a.k ? b : a));
    }
  }

  if (!bestFit) {
    return { error: "Could not identify a log-linear declining terminal phase (lambda_z > 0)." };
  }

  const lambdaZ = -bestFit.fit.slope;
  const halfLife = Math.LN2 / lambdaZ;
  const clastPred = Math.exp(bestFit.fit.intercept - lambdaZ * tlast);

  // For IV bolus starting at t > 0, back-extrapolate C0 and include [0, t0].
  let c0: number | undefined;
  let aucLast = 0;
  let aumcLast = 0;
  // First positive index (leading pre-dose zeros may precede it).
  let firstPosIdx = 0;
  while (firstPosIdx < c.length && c[firstPosIdx]! <= 0) firstPosIdx++;
  if (route === "iv-bolus") {
    if (t[firstPosIdx]! === 0) {
      c0 = c[firstPosIdx]!;
    } else {
      // Back-extrapolate from the first two POSITIVE points only:
      // log(0) on a leading/embedded zero gave NaN C0/AUC (sweep 173).
      const posIdx = c.map((ci, i) => (ci > 0 ? i : -1)).filter((i) => i >= 0);
      const i0 = posIdx[0]!;
      const i1 = posIdx[1];
      const slope0 =
        i1 !== undefined ? (Math.log(c[i1]!) - Math.log(c[i0]!)) / (t[i1]! - t[i0]!) : -lambdaZ;
      c0 =
        slope0 < 0
          ? Math.exp(Math.log(c[i0]!) - slope0 * t[i0]!)
          : Math.exp(bestFit.fit.intercept);
      if (!Number.isFinite(c0) || c0 <= 0) {
        return { error: "IV bolus C0 back-extrapolation did not produce a finite positive C0." };
      }
      const seg0 = trapSegment(0, c0, t[i0]!, c[i0]!, aucMethod);
      aucLast += seg0.dAuc;
      aumcLast += seg0.dAumc;
      notes.push("IV bolus C0 back-extrapolated to t = 0.");
    }
  }

  for (let i = route === "iv-bolus" ? firstPosIdx : 0; i < lastPosIdx; i++) {
    const seg = trapSegment(t[i]!, c[i]!, t[i + 1]!, c[i + 1]!, aucMethod);
    aucLast += seg.dAuc;
    aumcLast += seg.dAumc;
  }

  const aucInfObs = aucLast + clast / lambdaZ;
  const aucInfPred = aucLast + clastPred / lambdaZ;
  const pctExtrapObs = aucInfObs > 0 ? ((clast / lambdaZ) / aucInfObs) * 100 : 0;
  const aumcInfObs = aumcLast + (tlast * clast) / lambdaZ + clast / (lambdaZ * lambdaZ);
  const mrtLast = aucLast > 0 ? aumcLast / aucLast : 0;
  const mrtInf = aucInfObs > 0 ? aumcInfObs / aucInfObs : 0;

  if (pctExtrapObs > 20) {
    notes.push(`AUC extrapolation (${pctExtrapObs.toFixed(1)}%) exceeds 20% guideline.`);
  }

  const result: NcaResult = {
    cmax,
    tmax,
    clast,
    tlast,
    ...(c0 !== undefined ? { c0 } : {}),
    aucLast,
    aumcLast,
    lambdaZ,
    r2: bestFit.fit.r2,
    adjR2: bestFit.fit.adjR2,
    terminalCount: bestFit.k,
    halfLife,
    aucInfObs,
    aucInfPred,
    pctExtrapObs,
    mrtLast,
    mrtInf,
    notes,
  };

  if (opts?.dose !== undefined && aucInfObs > 0) {
    const clObs = opts.dose / aucInfObs;
    const vzObs = clObs / lambdaZ;
    result.clObs = clObs;
    result.vzObs = vzObs;
    if (route === "iv-bolus") {
      result.vssObs = clObs * mrtInf;
    }
  }

  return result;
}
