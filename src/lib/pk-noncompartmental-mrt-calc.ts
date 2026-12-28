// Non-Compartmental PK (Linear-Up/Log-Down AUC, AUMC, MRT, Steady-State & Extrap QC) (Roadmap D4-121).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PkPoint {
  time: number;
  conc: number;
}

export function parsePkTimeConcText(raw: string): Result<{ points: PkPoint[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) {
    return { ok: false, error: "Provide at least 3 time,conc rows." };
  }
  const splitRow = (l: string) => { const t = l.split(/[,\t;]/).map((s) => s.trim()); while (t.length && t[t.length - 1] === "") t.pop(); return t; };
  const first = splitRow(lines[0]);
  const hasHeader = first.length >= 2 && first.slice(0, 2).every((tok) => tok !== "" && !Number.isFinite(Number(tok)));
  if (hasHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) {
    return { ok: false, error: "Header contains invalid label (NaN/Inf)." };
  }
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const points: PkPoint[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must have exactly 2 values (time, conc).` };
    }
    const time = Number(toks[0]);
    const conc = Number(toks[1]);
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(conc) || conc < 0) {
      return { ok: false, error: `Row ${i + 1} must contain finite non-negative time and conc.` };
    }
    points.push({ time, conc });
  }
  if (points.length < 3) {
    return { ok: false, error: "Provide at least 3 numeric time,conc points." };
  }
  points.sort((a, b) => a.time - b.time);
  return { ok: true, points };
}

export interface NcaLinLogResult {
  aucLast: number;
  aucInf: number;
  aucExtrapPct: number;
  aumcLast: number;
  aumcInf: number;
  lambdaZ: number;
  tHalf: number;
  mrt: number;
  clearance: number;
  vz: number;
  vss: number | null;
  adjR2: number;
  tableData: TableData;
}

export function computeNcaLinLog(input: {
  points: PkPoint[];
  dose: number;
  route: "iv-bolus" | "extravascular";
  terminalPoints?: number;
}): Result<NcaLinLogResult> {
  const { points, dose, route } = input ?? {};
  if (route !== "iv-bolus" && route !== "extravascular") {
    return { ok: false, error: 'route must be "iv-bolus" or "extravascular".' };
  }
  if (!Array.isArray(points) || points.length < 3 || !Number.isFinite(dose) || dose <= 0) {
    return { ok: false, error: "Provide >= 3 time,conc points and finite dose > 0." };
  }
  const pts = [...points].sort((a, b) => a.time - b.time);
  for (let i = 0; i < pts.length; i++) {
    if (!Number.isFinite(pts[i].time) || pts[i].time < 0 || !Number.isFinite(pts[i].conc) || pts[i].conc < 0) {
      return { ok: false, error: "All times and concentrations must be finite and >= 0." };
    }
    if (i > 0 && pts[i].time <= pts[i - 1].time) {
      return { ok: false, error: "Times must be strictly increasing." };
    }
  }
  const k = input.terminalPoints ?? 3;
  if (!Number.isInteger(k) || k < 3 || k > pts.length) {
    return { ok: false, error: "terminalPoints must be an integer in [3, number of points]." };
  }
  const term = pts.slice(pts.length - k);
  if (term.some((p) => p.conc <= 0)) {
    return { ok: false, error: "Terminal elimination points must have conc > 0." };
  }
  // Log-linear OLS for lambda_z
  const mt = term.reduce((s, p) => s + p.time, 0) / k;
  const ml = term.reduce((s, p) => s + Math.log(p.conc), 0) / k;
  let num = 0;
  let den = 0;
  let ssTot = 0;
  for (const p of term) {
    const dt = p.time - mt;
    const dl = Math.log(p.conc) - ml;
    num += dt * dl;
    den += dt * dt;
    ssTot += dl * dl;
  }
  if (den <= 0) return { ok: false, error: "Terminal times cannot be identical." };
  const slope = num / den;
  if (slope >= 0) {
    return { ok: false, error: "Terminal phase is not decaying (lambda_z <= 0)." };
  }
  const lambdaZ = -slope;
  const intercept = ml - slope * mt;
  const ssRes = term.reduce((s, p) => {
    const err = Math.log(p.conc) - (intercept + slope * p.time);
    return s + err * err;
  }, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;
  const adjR2 = k > 2 ? 1 - ((1 - r2) * (k - 1)) / (k - 2) : r2;

  // Linear-up / log-down trapezoidal rule
  let aucLast = 0;
  let aumcLast = 0;
  // AUC_0->t must start at t=0: if the first sample is later, add the
  // 0->t_first segment (extravascular: linear from C=0 at dose time;
  // IV bolus: log-linear back-extrapolation of C0 from the first two
  // points). Omitting it understated AUC and overstated CL/MRT error.
  if (pts[0].time > 0) {
    const t1 = pts[0].time;
    const c1 = pts[0].conc;
    let c0 = 0;
    if (route === "iv-bolus" && pts[1].conc > 0 && c1 > pts[1].conc) {
      const kBack = Math.log(c1 / pts[1].conc) / (pts[1].time - t1);
      c0 = c1 * Math.exp(kBack * t1);
    }
    if (c0 > c1 && c1 > 0) {
      const lnRatio = Math.log(c0 / c1);
      aucLast += ((c0 - c1) / lnRatio) * t1;
      aumcLast += ((t1 * c1) / -lnRatio + ((c0 - c1) * t1) / (lnRatio * lnRatio)) * t1;
    } else {
      aucLast += 0.5 * (c0 + c1) * t1;
      aumcLast += 0.5 * (t1 * c1) * t1;
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const t0 = pts[i].time;
    const t1 = pts[i + 1].time;
    const c0 = pts[i].conc;
    const c1 = pts[i + 1].conc;
    const dt = t1 - t0;
    if (c1 < c0 && c1 > 0 && c0 > 0) {
      const lnRatio = Math.log(c0 / c1);
      aucLast += ((c0 - c1) / lnRatio) * dt;
      aumcLast += ((t1 * c1 - t0 * c0) / -lnRatio + ((c0 - c1) * dt) / (lnRatio * lnRatio)) * dt;
    } else {
      aucLast += 0.5 * (c0 + c1) * dt;
      aumcLast += 0.5 * (t0 * c0 + t1 * c1) * dt;
    }
  }
  const last = pts[pts.length - 1];
  const aucTail = last.conc / lambdaZ;
  const aumcTail = (last.time * last.conc) / lambdaZ + last.conc / (lambdaZ * lambdaZ);
  const aucInf = aucLast + aucTail;
  const aumcInf = aumcLast + aumcTail;
  const aucExtrapPct = aucInf > 0 ? (aucTail / aucInf) * 100 : 0;
  const tHalf = Math.LN2 / lambdaZ;
  const mrt = aumcInf / aucInf;
  const clearance = dose / aucInf;
  const vz = clearance / lambdaZ;
  const vss = route === "iv-bolus" ? clearance * mrt : null;

  const tableData: TableData = {
    columns: ["PK Parameter", "Value", "Note"],
    rows: [
      ["AUC_0→t", aucLast.toFixed(2), "Linear-up / log-down"],
      ["AUC_0→∞", aucInf.toFixed(2), `Extrap: ${aucExtrapPct.toFixed(1)}%`],
      ["AUMC_0→∞", aumcInf.toFixed(2), "First moment"],
      ["λ_z / t½", `${lambdaZ.toFixed(4)} / ${tHalf.toFixed(2)}`, `adj R²=${adjR2.toFixed(4)}`],
      ["MRT", mrt.toFixed(2), route === "iv-bolus" ? "IV bolus" : "MRT_ev (includes MAT)"],
      [route === "iv-bolus" ? "CL" : "CL/F", clearance.toFixed(3), `Vz=${vz.toFixed(2)}`],
      ["Vss", vss !== null ? vss.toFixed(2) : "N/A", vss !== null ? "CL × MRT" : "Extravascular (MAT confounding)"],
    ],
  };

  return { ok: true, aucLast, aucInf, aucExtrapPct, aumcLast, aumcInf, lambdaZ, tHalf, mrt, clearance, vz, vss, adjR2, tableData };
}

export interface NcaSteadyStateResult {
  cAvg: number;
  ptfPct: number;
  swingPct: number;
  rAc: number;
  clSs: number;
  tableData: TableData;
}

export function computeNcaSteadyState(input: {
  aucTau: number;
  cMaxSs: number;
  cMinSs: number;
  tau: number;
  dose: number;
  tHalf: number;
}): Result<NcaSteadyStateResult> {
  const { aucTau, cMaxSs, cMinSs, tau, dose, tHalf } = input ?? {};
  if ([aucTau, cMaxSs, cMinSs, tau, dose, tHalf].some((v) => !Number.isFinite(v)) || aucTau <= 0 || tau <= 0 || dose <= 0 || tHalf <= 0 || cMinSs <= 0 || cMaxSs < cMinSs) {
    return { ok: false, error: "Require finite positive values with Cmax_ss >= Cmin_ss > 0." };
  }
  const ke = Math.LN2 / tHalf;
  const cAvg = aucTau / tau;
  const ptfPct = ((cMaxSs - cMinSs) / cAvg) * 100;
  const swingPct = ((cMaxSs - cMinSs) / cMinSs) * 100;
  const rAc = 1 / (1 - Math.exp(-ke * tau));
  const clSs = dose / aucTau;

  const tableData: TableData = {
    columns: ["Steady-State Metric", "Value"],
    rows: [
      ["C_avg", cAvg.toFixed(3)],
      ["%PTF", `${ptfPct.toFixed(1)}%`],
      ["%Swing", `${swingPct.toFixed(1)}%`],
      ["Accumulation ratio (R_ac)", rAc.toFixed(3)],
      ["CL_ss", clSs.toFixed(3)],
    ],
  };

  return { ok: true, cAvg, ptfPct, swingPct, rAc, clSs, tableData };
}

export interface NcaExtrapQcResult {
  passFdaEma: boolean;
  spanRatio: number;
  minAdditionalTimeForTarget: number;
  tableData: TableData;
}

export function computeNcaExtrapQc(input: {
  aucExtrapPct: number;
  tStart: number;
  tLast: number;
  tHalf: number;
  adjR2: number;
  targetExtrapPct?: number;
}): Result<NcaExtrapQcResult> {
  const { aucExtrapPct, tStart, tLast, tHalf, adjR2 } = input ?? {};
  const targetExtrapPct = input?.targetExtrapPct ?? 20;
  if ([aucExtrapPct, tStart, tLast, tHalf, adjR2, targetExtrapPct].some((v) => !Number.isFinite(v)) || aucExtrapPct < 0 || aucExtrapPct >= 100 || tLast <= tStart || tHalf <= 0 || targetExtrapPct <= 0 || targetExtrapPct >= 100) {
    return { ok: false, error: "Check finite bounds: 0 <= %extrap < 100, tLast > tStart, tHalf > 0." };
  }
  const passFdaEma = aucExtrapPct <= 20;
  const spanRatio = (tLast - tStart) / tHalf;
  const minAdditionalTimeForTarget = aucExtrapPct <= targetExtrapPct
    ? 0
    : (tHalf / Math.LN2) * Math.log(aucExtrapPct / targetExtrapPct);

  const tableData: TableData = {
    columns: ["QC Criterion", "Value", "Status"],
    rows: [
      ["AUC_%extrap", `${aucExtrapPct.toFixed(1)}%`, passFdaEma ? "PASS (<= 20%)" : "FAIL (> 20%)"],
      ["Terminal span / t½", `${spanRatio.toFixed(2)}×`, spanRatio >= 2 ? "PASS (>= 2×)" : "WARN (< 2×)"],
      ["Adjusted R²", adjR2.toFixed(4), adjR2 >= 0.85 ? "GOOD" : "WARN"],
      [`Extra time for ${targetExtrapPct}%`, `${minAdditionalTimeForTarget.toFixed(2)}`, minAdditionalTimeForTarget === 0 ? "Met" : "Needed"],
    ],
  };

  return { ok: true, passFdaEma, spanRatio, minAdditionalTimeForTarget, tableData };
}
