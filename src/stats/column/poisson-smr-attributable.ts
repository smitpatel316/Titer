// Poisson SMR (Exact Ulm/Byar), Attributable Fraction (Levin/Miettinen) & Fay-Feuer Direct Standardization (Roadmap S2-167).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
const BAD_LABEL = /^(nan|inf(inity)?)$/i;

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  const x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / x);
}

/** Regularized lower incomplete gamma P(a, x). */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const gln = logGamma(a);
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 300; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-13) break;
    }
    return Math.min(1, Math.max(0, sum * Math.exp(-x + a * Math.log(x) - gln)));
  }
  // Continued fraction for Q(a, x) = 1 - P(a, x)
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 300; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  const q = Math.exp(-x + a * Math.log(x) - gln) * h;
  return Math.min(1, Math.max(0, 1 - q));
}

/** Standard normal quantile (Acklam rational approximation). */
function normInv(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pLow) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-0.5 * z * z);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return z >= 0 ? 1 - p : p;
}

/** Inverse chi-square quantile via Wilson-Hilferty seed + Newton refinement on gammaP. */
function chi2Inv(p: number, df: number): number {
  if (p <= 0) return 0;
  if (df <= 0) return 0;
  const a = df / 2;
  const z = normInv(p);
  const wh = df * Math.pow(Math.max(0.05, 1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df))), 3);
  let x = Math.max(1e-10, wh);
  const gln = logGamma(a);
  for (let i = 0; i < 40; i++) {
    const f = gammaP(a, x / 2) - p;
    const pdf = 0.5 * Math.exp(-x / 2 + (a - 1) * Math.log(x / 2) - gln);
    if (!Number.isFinite(pdf) || pdf < 1e-30) break;
    const step = f / pdf;
    const xNext = x - step;
    x = xNext > 0 ? xNext : x * 0.5;
    if (Math.abs(step) < 1e-10 * Math.max(1, x)) break;
  }
  return x;
}

function poissonLogPmf(k: number, mu: number): number {
  return k * Math.log(mu) - mu - logGamma(k + 1);
}

function exactPoissonTwoSidedP(observed: number, expected: number): number {
  if (observed > 500 || expected > 500) {
    const z = (observed - expected) / Math.sqrt(expected);
    return Math.min(1, 2 * (1 - normCdf(Math.abs(z))));
  }
  const pObs = poissonLogPmf(observed, expected);
  const eps = 1e-12;
  const kMax = Math.max(observed + 20, Math.ceil(expected + 10 * Math.sqrt(expected) + 20));
  let sum = 0;
  for (let k = 0; k <= kMax; k++) {
    const lp = poissonLogPmf(k, expected);
    if (lp <= pObs + eps) sum += Math.exp(lp);
  }
  return Math.min(1, Math.max(0, sum));
}

export interface SmrResult {
  smr: number;
  exactLo: number;
  exactHi: number;
  byarLo: number;
  byarHi: number;
  pValue: number;
  tableData: TableData;
}

export function computeSmrByar(input: { observed: number; expected: number; alpha?: number }): Result<SmrResult> {
  const { observed, expected, alpha = 0.05 } = input ?? {};
  if (!Number.isFinite(observed) || observed < 0 || !Number.isInteger(observed)) {
    return { ok: false, error: "Observed events must be a non-negative integer." };
  }
  if (!Number.isFinite(expected) || expected <= 0) {
    return { ok: false, error: "Expected events must be a finite number > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must be in (0, 0.5)." };
  }
  const smr = observed / expected;
  const exactLo = observed === 0 ? 0 : (0.5 * chi2Inv(alpha / 2, 2 * observed)) / expected;
  const exactHi = (0.5 * chi2Inv(1 - alpha / 2, 2 * (observed + 1))) / expected;
  const z = normInv(1 - alpha / 2);
  const byarLo = observed === 0
    ? 0
    : (observed * Math.pow(Math.max(0, 1 - 1 / (9 * observed) - z / (3 * Math.sqrt(observed))), 3)) / expected;
  const byarHi = ((observed + 1) * Math.pow(1 - 1 / (9 * (observed + 1)) + z / (3 * Math.sqrt(observed + 1)), 3)) / expected;
  const pValue = exactPoissonTwoSidedP(observed, expected);
  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["SMR (O/E)", smr.toFixed(4), `O=${observed}, E=${expected}`],
      ["Exact CI low", exactLo.toFixed(4), `${((1 - alpha) * 100).toFixed(0)}% Ulm`],
      ["Exact CI high", exactHi.toFixed(4), `${((1 - alpha) * 100).toFixed(0)}% Ulm`],
      ["Byar CI low", byarLo.toFixed(4), "Wilson-Hilferty"],
      ["Byar CI high", byarHi.toFixed(4), "Wilson-Hilferty"],
      [observed > 500 || expected > 500 ? "Two-sided p (normal approx.)" : "Exact two-sided p", pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4), observed > 500 || expected > 500 ? "Normal approximation (O or E > 500)" : "Poisson exact"],
    ],
  };
  return { ok: true, smr, exactLo, exactHi, byarLo, byarHi, pValue, tableData };
}

export interface PafResult {
  paf: number;
  afe: number;
  preventedFraction: number | null;
  pafLo: number | null;
  pafHi: number | null;
  method: "levin" | "miettinen";
  tableData: TableData;
}

export function computePafLevin(input: {
  prevalenceExposed: number;
  rr: number;
  rrLo?: number;
  rrHi?: number;
  caseExposure?: number;
}): Result<PafResult> {
  const { prevalenceExposed, rr, rrLo, rrHi, caseExposure } = input ?? {};
  if (!Number.isFinite(prevalenceExposed) || prevalenceExposed <= 0 || prevalenceExposed > 1) {
    return { ok: false, error: "prevalenceExposed must be in (0, 1]." };
  }
  if (!Number.isFinite(rr) || rr <= 0) {
    return { ok: false, error: "Rate/risk ratio (rr) must be finite and > 0." };
  }
  if (caseExposure !== undefined && (!Number.isFinite(caseExposure) || caseExposure < 0 || caseExposure > 1)) {
    return { ok: false, error: "caseExposure must be in [0, 1]." };
  }
  const hasCi = rrLo !== undefined || rrHi !== undefined;
  if (hasCi) {
    if (rrLo === undefined || rrHi === undefined || !Number.isFinite(rrLo) || !Number.isFinite(rrHi) || rrLo <= 0 || rrLo > rr || rr > rrHi) {
      return { ok: false, error: "Confidence limits must satisfy 0 < rrLo <= rr <= rrHi." };
    }
  }
  const useMiettinen = caseExposure !== undefined;
  const pafOf = (r: number) =>
    useMiettinen ? (caseExposure! * (r - 1)) / r : (prevalenceExposed * (r - 1)) / (1 + prevalenceExposed * (r - 1));
  const paf = pafOf(rr);
  const afe = (rr - 1) / rr;
  const preventedFraction = rr < 1 ? prevalenceExposed * (1 - rr) : null;
  const pafLo = hasCi ? pafOf(rrLo!) : null;
  const pafHi = hasCi ? pafOf(rrHi!) : null;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      [useMiettinen ? "Miettinen PAF" : "Levin PAF", paf.toFixed(4)],
      ["Attributable fraction (exposed)", afe.toFixed(4)],
      ["PAF CI low", pafLo === null ? "—" : pafLo.toFixed(4)],
      ["PAF CI high", pafHi === null ? "—" : pafHi.toFixed(4)],
      ["Prevented fraction (when RR<1)", preventedFraction === null ? "—" : preventedFraction.toFixed(4)],
    ],
  };
  return { ok: true, paf, afe, preventedFraction, pafLo, pafHi, method: useMiettinen ? "miettinen" : "levin", tableData };
}

export interface DirectStratum {
  stratum: string;
  events: number;
  personTime: number;
  stdWeight: number;
}

export function parseDirectStrataText(text: string): Result<{ strata: DirectStratum[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const strata: DirectStratum[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 4) {
      if (i === 0 && Number.isNaN(Number(parts[1]))) continue;
      return { ok: false, error: `Row ${i + 1}: expected 4 columns (stratum, events, personTime, stdWeight).` };
    }
    const [label, eStr, ptStr, wStr] = parts;
    if (i === 0 && parseStrictFinite(eStr) === null && parseStrictFinite(ptStr) === null) continue;
    if (!label || BAD_LABEL.test(label)) {
      return { ok: false, error: `Row ${i + 1}: stratum label cannot be empty, NaN, or Infinity.` };
    }
    const events = parseStrictFinite(eStr);
    const personTime = parseStrictFinite(ptStr);
    const stdWeight = parseStrictFinite(wStr);
    if (events === null || personTime === null || stdWeight === null) {
      return { ok: false, error: `Row ${i + 1}: events, personTime, and stdWeight must be finite numbers.` };
    }
    strata.push({ stratum: label, events, personTime, stdWeight });
  }
  if (strata.length < 2) return { ok: false, error: "Need at least 2 strata rows." };
  return { ok: true, strata };
}

export interface DirectStdResult {
  crudeRate: number;
  dsr: number;
  seDsr: number;
  ciLo: number;
  ciHi: number;
  multiplier: number;
  tableData: TableData;
}

export function computeDirectStdRate(input: { strata: DirectStratum[]; multiplier?: number; alpha?: number }): Result<DirectStdResult> {
  const { strata, multiplier = 100000, alpha = 0.05 } = input ?? {};
  if (!Array.isArray(strata) || strata.length < 2) return { ok: false, error: "Provide at least 2 strata." };
  if (!Number.isFinite(multiplier) || multiplier <= 0) return { ok: false, error: "multiplier must be > 0." };
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return { ok: false, error: "alpha must be in (0, 0.5)." };
  let totalEvents = 0;
  let totalPt = 0;
  let totalW = 0;
  for (let i = 0; i < strata.length; i++) {
    const s = strata[i];
    if (!s.stratum || BAD_LABEL.test(s.stratum.trim())) return { ok: false, error: `Stratum ${i + 1}: invalid label.` };
    if (!Number.isFinite(s.events) || s.events < 0) return { ok: false, error: `Stratum ${s.stratum}: events must be >= 0.` };
    if (!Number.isFinite(s.personTime) || s.personTime <= 0) return { ok: false, error: `Stratum ${s.stratum}: personTime must be > 0.` };
    if (!Number.isFinite(s.stdWeight) || s.stdWeight <= 0) return { ok: false, error: `Stratum ${s.stratum}: stdWeight must be > 0.` };
    totalEvents += s.events;
    totalPt += s.personTime;
    totalW += s.stdWeight;
  }
  let y = 0;
  let v = 0;
  let wMax = 0;
  for (const s of strata) {
    const wi = s.stdWeight / totalW;
    const rate = s.events / s.personTime;
    y += wi * rate;
    v += (wi * wi * s.events) / (s.personTime * s.personTime);
    const wTerm = wi / s.personTime;
    if (wTerm > wMax) wMax = wTerm;
  }
  // Fay-Feuer (1997) Gamma CI
  const lo = y === 0 ? 0 : (v / (2 * y)) * chi2Inv(alpha / 2, (2 * y * y) / v);
  const yHi = y + wMax;
  const vHi = v + wMax * wMax;
  const hi = (vHi / (2 * yHi)) * chi2Inv(1 - alpha / 2, (2 * yHi * yHi) / vHi);
  const crudeRate = (totalEvents / totalPt) * multiplier;
  const dsr = y * multiplier;
  const seDsr = Math.sqrt(v) * multiplier;
  const ciLo = lo * multiplier;
  const ciHi = hi * multiplier;
  const tableData: TableData = {
    columns: ["Metric", `Rate per ${multiplier}`],
    rows: [
      ["Crude rate", crudeRate.toFixed(2)],
      ["Direct standardized rate", dsr.toFixed(2)],
      ["SE (DSR)", seDsr.toFixed(2)],
      ["Fay-Feuer CI low", ciLo.toFixed(2)],
      ["Fay-Feuer CI high", ciHi.toFixed(2)],
    ],
  };
  return { ok: true, crudeRate, dsr, seDsr, ciLo, ciHi, multiplier, tableData };
}
