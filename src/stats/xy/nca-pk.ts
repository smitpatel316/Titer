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
        ((t1 * c1 - t2 * c2) / lnRatio) * dt - ((c1 - c2) / (lnRatio * lnRatio)) * dt * dt;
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
  const notes: string[] = [];

  const t: number[] = [];
  const c: number[] = [];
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
    if (blqHandling === "omit" && ci === 0) continue;
    t.push(ti);
    c.push(ci);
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
    const k = Math.floor(opts.terminalPoints);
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
    for (let k = 3; k <= termIndices.length; k++) {
      const subset = termIndices.slice(-k);
      const fit = fitOls(
        subset.map((i) => t[i]!),
        subset.map((i) => Math.log(c[i]!)),
      );
      if (!fit || fit.slope >= 0) continue;
      if (
        !bestFit ||
        fit.adjR2 > bestFit.fit.adjR2 + 1e-4 ||
        (Math.abs(fit.adjR2 - bestFit.fit.adjR2) <= 1e-4 && k > bestFit.k)
      ) {
        bestFit = { fit, k };
      }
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
  if (route === "iv-bolus") {
    if (t[0]! === 0) {
      c0 = c[0]!;
    } else {
      const slope0 = (Math.log(c[1]!) - Math.log(c[0]!)) / (t[1]! - t[0]!);
      c0 = slope0 < 0 ? Math.exp(Math.log(c[0]!) - slope0 * t[0]!) : Math.exp(bestFit.fit.intercept);
      const seg0 = trapSegment(0, c0, t[0]!, c[0]!, aucMethod);
      aucLast += seg0.dAuc;
      aumcLast += seg0.dAumc;
      notes.push("IV bolus C0 back-extrapolated to t = 0.");
    }
  }

  for (let i = 0; i < lastPosIdx; i++) {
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

  if (opts?.dose !== undefined && Number.isFinite(opts.dose) && opts.dose > 0 && aucInfObs > 0) {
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
