// Constant-Rate IV Infusion, Exact Loading Bolus + Maintenance & Post-Infusion Decay (Roadmap D4-109).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface InfusionProfileResult {
  kePerH: number;
  tHalfH: number;
  cSsMgL: number;
  cAtTMgL: number;
  pctSteadyState: number;
  t90H: number;
  tableData: TableData;
}

export function computeInfusionProfile(input: {
  rateMgPerH: number;
  clLPerH: number;
  vdL: number;
  timeH: number;
}): Result<InfusionProfileResult> {
  const { rateMgPerH, clLPerH, vdL, timeH } = input ?? {};
  if (!Number.isFinite(rateMgPerH) || rateMgPerH <= 0) return { ok: false, error: "Infusion rate R must be > 0." };
  if (!Number.isFinite(clLPerH) || clLPerH <= 0) return { ok: false, error: "CL must be > 0." };
  if (!Number.isFinite(vdL) || vdL <= 0) return { ok: false, error: "Vd must be > 0." };
  if (!Number.isFinite(timeH) || timeH < 0) return { ok: false, error: "timeH must be >= 0." };
  const kePerH = clLPerH / vdL;
  const tHalfH = Math.LN2 / kePerH;
  const cSsMgL = rateMgPerH / clLPerH;
  const cAtTMgL = cSsMgL * (1 - Math.exp(-kePerH * timeH));
  const pctSteadyState = (cAtTMgL / cSsMgL) * 100;
  const t90H = Math.LN10 / kePerH;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["ke (h⁻¹) / t½ (h)", `${kePerH.toFixed(4)} / ${tHalfH.toFixed(2)}`],
      ["C_ss (mg/L)", cSsMgL.toFixed(3)],
      [`C(${timeH} h) (mg/L)`, cAtTMgL.toFixed(3)],
      ["% of steady state", `${pctSteadyState.toFixed(1)}%`],
      ["Time to 90% C_ss (h)", t90H.toFixed(2)],
    ],
  };
  return { ok: true, kePerH, tHalfH, cSsMgL, cAtTMgL, pctSteadyState, t90H, tableData };
}

export interface BolusPlusInfusionResult {
  loadingBolusMg: number;
  maintRateMgPerH: number;
  cAtEvalMgL: number;
  deviationPct: number;
  tableData: TableData;
}

export function computeBolusPlusInfusion(input: {
  targetCssMgL: number;
  clLPerH: number;
  vdL: number;
  actualBolusMg?: number;
  evalTimeH?: number;
}): Result<BolusPlusInfusionResult> {
  const { targetCssMgL, clLPerH, vdL, actualBolusMg, evalTimeH = 2 } = input ?? {};
  if (!Number.isFinite(targetCssMgL) || targetCssMgL <= 0) return { ok: false, error: "targetCss must be > 0." };
  if (!Number.isFinite(clLPerH) || clLPerH <= 0) return { ok: false, error: "CL must be > 0." };
  if (!Number.isFinite(vdL) || vdL <= 0) return { ok: false, error: "Vd must be > 0." };
  if (!Number.isFinite(evalTimeH) || evalTimeH < 0) return { ok: false, error: "evalTimeH must be >= 0." };
  const loadingBolusMg = targetCssMgL * vdL;
  const bolus = actualBolusMg ?? loadingBolusMg;
  if (!Number.isFinite(bolus) || bolus < 0) return { ok: false, error: "actualBolusMg must be >= 0." };
  const maintRateMgPerH = targetCssMgL * clLPerH;
  const ke = clLPerH / vdL;
  const cAtEvalMgL = (bolus / vdL) * Math.exp(-ke * evalTimeH) + (maintRateMgPerH / clLPerH) * (1 - Math.exp(-ke * evalTimeH));
  const deviationPct = ((cAtEvalMgL - targetCssMgL) / targetCssMgL) * 100;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Exact loading bolus (mg)", loadingBolusMg.toFixed(2)],
      ["Maintenance rate (mg/h)", maintRateMgPerH.toFixed(2)],
      [`C(${evalTimeH} h) (mg/L)`, cAtEvalMgL.toFixed(3)],
      ["Deviation from target (%)", deviationPct.toFixed(2)],
    ],
  };
  return { ok: true, loadingBolusMg, maintRateMgPerH, cAtEvalMgL, deviationPct, tableData };
}

export interface PostInfusionDecayResult {
  cEndInfMgL: number;
  cPostMgL: number;
  auc0InfMgHPerL: number;
  tableData: TableData;
}

export function computePostInfusionDecay(input: {
  rateMgPerH: number;
  tInfH: number;
  clLPerH: number;
  vdL: number;
  postStopH: number;
}): Result<PostInfusionDecayResult> {
  const { rateMgPerH, tInfH, clLPerH, vdL, postStopH } = input ?? {};
  if (!Number.isFinite(rateMgPerH) || rateMgPerH <= 0) return { ok: false, error: "rateMgPerH must be > 0." };
  if (!Number.isFinite(tInfH) || tInfH <= 0) return { ok: false, error: "tInfH must be > 0." };
  if (!Number.isFinite(clLPerH) || clLPerH <= 0) return { ok: false, error: "CL must be > 0." };
  if (!Number.isFinite(vdL) || vdL <= 0) return { ok: false, error: "Vd must be > 0." };
  if (!Number.isFinite(postStopH) || postStopH < 0) return { ok: false, error: "postStopH must be >= 0." };
  const ke = clLPerH / vdL;
  const cEndInfMgL = (rateMgPerH / clLPerH) * (1 - Math.exp(-ke * tInfH));
  const cPostMgL = cEndInfMgL * Math.exp(-ke * postStopH);
  const auc0InfMgHPerL = (rateMgPerH * tInfH) / clLPerH;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["C_end of infusion (mg/L)", cEndInfMgL.toFixed(3)],
      [`C(+${postStopH} h post) (mg/L)`, cPostMgL.toFixed(3)],
      ["AUC_0→∞ (mg·h/L)", auc0InfMgHPerL.toFixed(3)],
    ],
  };
  return { ok: true, cEndInfMgL, cPostMgL, auc0InfMgHPerL, tableData };
}
