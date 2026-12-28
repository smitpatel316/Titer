// Bioequivalence Reference-Scaled Average BE (FDA RSABE & EMA ABEL) (Roadmap D4-143).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FdaRsabeResult {
  thetaS: number;
  linearizedBound: number;
  gmrInRange: boolean;
  scaledEligible: boolean;
  pass: boolean;
  tableData: TableData;
}

export function computeFdaRsabeBound(input: {
  gmrPct: number;
  ci90LoPct: number;
  ci90HiPct: number;
  sWr: number;
}): Result<FdaRsabeResult> {
  const { gmrPct, ci90LoPct, ci90HiPct, sWr } = input ?? {};
  if ([gmrPct, ci90LoPct, ci90HiPct, sWr].some((v) => !Number.isFinite(v) || v <= 0) || ci90LoPct >= ci90HiPct) {
    return { ok: false, error: "Require positive GMR, CI90 lo < hi, and s_WR > 0." };
  }
  const thetaS = Math.pow(Math.log(1.25) / 0.25, 2);
  const scaledEligible = sWr >= 0.294;
  const gmrInRange = gmrPct >= 80 && gmrPct <= 125;
  const worstLog = Math.max(Math.abs(Math.log(ci90LoPct / 100)), Math.abs(Math.log(ci90HiPct / 100)));
  const linearizedBound = worstLog * worstLog - thetaS * sWr * sWr;
  // NOTE: the FDA RSABE criterion is an upper 95% confidence bound on
  // (muT-muR)^2 - theta*sWR^2 from subject-level replicate data. It cannot be
  // computed from GMR/CI/sWR summaries alone; worstLog^2 - theta*sWR^2 is only
  // a point-estimate proxy. `pass` on the scaled path therefore means
  // "proxy pass", never a regulatory determination (see table wording).
  const pass = scaledEligible
    ? gmrInRange && linearizedBound <= 0
    : ci90LoPct >= 80 && ci90HiPct <= 125;
  const tableData: TableData = {
    columns: ["FDA RSABE Check", "Value"],
    rows: [
      ["Switching threshold s_WR >= 0.294", `${sWr.toFixed(3)} (${scaledEligible ? "SCALED" : "ABE"})`],
      ["GMR point estimate", `${gmrPct.toFixed(1)}% (${gmrInRange ? "OK" : "OUT"})`],
      ["Linearized upper proxy", linearizedBound.toFixed(4)],
      ["Verdict", scaledEligible ? (pass ? "PROXY PASS (not FDA RSABE bound)" : "PROXY FAIL") : pass ? "PASS (ABE limits)" : "FAIL (ABE limits)"],
    ],
  };
  return { ok: true, thetaS, linearizedBound, gmrInRange, scaledEligible, pass, tableData };
}

export interface EmaWidenedResult {
  sWr: number;
  lowerLimitPct: number;
  upperLimitPct: number;
  widened: boolean;
  tableData: TableData;
}

export function computeEmaWidenedLimits(input: { cvWrPct: number }): Result<EmaWidenedResult> {
  const cvWrPct = input?.cvWrPct;
  if (!Number.isFinite(cvWrPct) || cvWrPct <= 0 || cvWrPct > 200) {
    return { ok: false, error: "CV_WR must be in (0, 200]%." };
  }
  const sWr = Math.sqrt(Math.log(1 + Math.pow(cvWrPct / 100, 2)));
  const widened = cvWrPct > 30;
  let lowerLimitPct = 80;
  let upperLimitPct = 125;
  if (widened) {
    if (cvWrPct >= 50) {
      lowerLimitPct = 69.84;
      upperLimitPct = 143.19;
    } else {
      lowerLimitPct = Math.exp(-0.76 * sWr) * 100;
      upperLimitPct = Math.exp(0.76 * sWr) * 100;
    }
  }
  const tableData: TableData = {
    columns: ["EMA ABEL Limits", "Value"],
    rows: [
      ["Within-subject s_WR", sWr.toFixed(4)],
      ["Widened eligible (CV_WR > 30%)", widened ? "YES" : "NO"],
      ["Acceptance limits (%)", `[${lowerLimitPct.toFixed(2)}, ${upperLimitPct.toFixed(2)}]`],
    ],
  };
  return { ok: true, sWr, lowerLimitPct, upperLimitPct, widened, tableData };
}

export interface CvwrSampleSizeResult {
  totalN: number;
  perSequenceN: number;
  tableData: TableData;
}

export function computeCvwrSampleSize(input: {
  cvWrPct: number;
  gmrPct?: number;
  targetPower?: number;
}): Result<CvwrSampleSizeResult> {
  const cvWrPct = input?.cvWrPct;
  const gmrPct = input?.gmrPct ?? 95;
  const power = input?.targetPower ?? 0.8;
  if (!Number.isFinite(cvWrPct) || cvWrPct <= 0 || cvWrPct > 200 || !Number.isFinite(gmrPct) || gmrPct <= 80 || gmrPct >= 125 || !Number.isFinite(power) || power <= 0.5 || power >= 0.999) {
    return { ok: false, error: "Require CV_WR in (0, 200]%, GMR in (80, 125)%, and power in (0.5, 0.999)." };
  }
  const sigma2 = Math.log(1 + Math.pow(cvWrPct / 100, 2));
  const delta = Math.abs(Math.log(gmrPct / 100));
  const margin = Math.log(1.25) - delta;
  const zAlpha = 1.64485362695147;
  // Acklam normal quantile for arbitrary power (previously a step function:
  // every power in (0.5,0.9) used z=0.842 and [0.9,0.999) used z=1.282).
  const zBeta = (() => {
    const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
    const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
    const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
    const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const q = power < 0.5 ? power : 1 - power;
    if (q < 0.02425) {
      const r = Math.sqrt(-2 * Math.log(q));
      const v = (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
      return power < 0.5 ? v : -v;
    }
    const r = power - 0.5;
    const s = r * r;
    return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
  })();
  // Replicate crossover halves variance factor relative to 2x2 parallel
  const rawN = (2 * sigma2 * Math.pow(zAlpha + zBeta, 2)) / (margin * margin);
  const perSequenceN = Math.max(6, Math.ceil(rawN / 2));
  const totalN = perSequenceN * 2;
  const tableData: TableData = {
    columns: ["BE Sample Size (2×2 Proxy)", "Value"],
    rows: [
      ["Assumed GMR / Power", `${gmrPct.toFixed(1)}% / ${(power * 100).toFixed(0)}%`],
      ["Per sequence n", `${perSequenceN}`],
      ["Total N (rounded even)", `${totalN}`],
    ],
  };
  return { ok: true, totalN, perSequenceN, tableData };
}