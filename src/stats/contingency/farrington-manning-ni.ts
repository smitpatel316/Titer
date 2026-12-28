// Farrington-Manning Non-Inferiority & Equivalence Score Test for Two Proportions (Roadmap S2-185).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function normalQuantile(p: number): number {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const q = p < 0.5 ? p : 1 - p;
  if (q < 0.02425) {
    const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
    const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const r = Math.sqrt(-2 * Math.log(q));
    const val = (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
    return p < 0.5 ? val : -val;
  }
  const r = p - 0.5;
  const s = r * r;
  return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}

// Constrained MLE for risk difference: p1 - p2 = delta0
function constrainedMleRd(x1: number, n1: number, x2: number, n2: number, delta0: number): { p1t: number; p2t: number } {
  const lo = Math.max(1e-12, -delta0 + 1e-12);
  const hi = Math.min(1 - 1e-12, 1 - delta0 - 1e-12);
  let bestP2 = (lo + hi) / 2;
  let bestLL = -Infinity;
  // Golden-section search on strictly concave log-likelihood in p2
  let a = lo;
  let b = hi;
  const ll = (p2: number) => {
    const p1 = p2 + delta0;
    let s = 0;
    if (x1 > 0) s += x1 * Math.log(p1);
    if (n1 - x1 > 0) s += (n1 - x1) * Math.log(1 - p1);
    if (x2 > 0) s += x2 * Math.log(p2);
    if (n2 - x2 > 0) s += (n2 - x2) * Math.log(1 - p2);
    return s;
  };
  const phi = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 80; i++) {
    const c = b - phi * (b - a);
    const d = a + phi * (b - a);
    const fc = ll(c);
    const fd = ll(d);
    if (fc < fd) {
      a = c;
      if (fd > bestLL) { bestLL = fd; bestP2 = d; }
    } else {
      b = d;
      if (fc > bestLL) { bestLL = fc; bestP2 = c; }
    }
  }
  return { p1t: bestP2 + delta0, p2t: bestP2 };
}

// Constrained MLE for risk ratio: p1 / p2 = rr0
function constrainedMleRr(x1: number, n1: number, x2: number, n2: number, rr0: number): { p1t: number; p2t: number } {
  const lo = 1e-12;
  const hi = Math.min(1 - 1e-12, (1 - 1e-12) / rr0);
  let a = lo;
  let b = hi;
  let bestP2 = (lo + hi) / 2;
  let bestLL = -Infinity;
  const ll = (p2: number) => {
    const p1 = p2 * rr0;
    let s = 0;
    if (x1 > 0) s += x1 * Math.log(p1);
    if (n1 - x1 > 0) s += (n1 - x1) * Math.log(1 - p1);
    if (x2 > 0) s += x2 * Math.log(p2);
    if (n2 - x2 > 0) s += (n2 - x2) * Math.log(1 - p2);
    return s;
  };
  const phi = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 80; i++) {
    const c = b - phi * (b - a);
    const d = a + phi * (b - a);
    const fc = ll(c);
    const fd = ll(d);
    if (fc < fd) {
      a = c;
      if (fd > bestLL) { bestLL = fd; bestP2 = d; }
    } else {
      b = d;
      if (fc > bestLL) { bestLL = fc; bestP2 = c; }
    }
  }
  return { p1t: bestP2 * rr0, p2t: bestP2 };
}

function scoreZRd(x1: number, n1: number, x2: number, n2: number, delta0: number): number {
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const { p1t, p2t } = constrainedMleRd(x1, n1, x2, n2, delta0);
  const v = (p1t * (1 - p1t)) / n1 + (p2t * (1 - p2t)) / n2;
  return v > 0 ? (p1 - p2 - delta0) / Math.sqrt(v) : 0;
}

function scoreZRr(x1: number, n1: number, x2: number, n2: number, rr0: number): number {
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const { p1t, p2t } = constrainedMleRr(x1, n1, x2, n2, rr0);
  const v = (p1t * (1 - p1t)) / n1 + (rr0 * rr0 * p2t * (1 - p2t)) / n2;
  return v > 0 ? (p1 - rr0 * p2) / Math.sqrt(v) : 0;
}

function bisectScore(fn: (d: number) => number, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  for (let i = 0; i < 60; i++) {
    const mid = (a + b) / 2;
    if (fn(mid) > 0) a = mid;
    else b = mid;
  }
  return (a + b) / 2;
}

export interface FarringtonManningResult {
  metric: "risk-difference" | "risk-ratio";
  hypothesis: "non-inferiority" | "equivalence";
  p1: number;
  p2: number;
  estimate: number;
  ciLo: number;
  ciHi: number;
  zStat: number;
  pValue: number;
  passes: boolean;
  requiredPerArmN: number;
  tableData: TableData;
}

export function computeFarringtonManningNi(input: {
  x1: number;
  n1: number;
  x2: number;
  n2: number;
  metric: "risk-difference" | "risk-ratio";
  hypothesis: "non-inferiority" | "equivalence";
  margin: number;
  alpha?: number;
  power?: number;
}): Result<FarringtonManningResult> {
  const { x1, n1, x2, n2, metric, hypothesis, margin } = input ?? {};
  if (metric !== "risk-difference" && metric !== "risk-ratio") {
    return { ok: false, error: 'metric must be "risk-difference" or "risk-ratio".' };
  }
  if (hypothesis !== "non-inferiority" && hypothesis !== "equivalence") {
    return { ok: false, error: 'hypothesis must be "non-inferiority" or "equivalence".' };
  }
  const alpha = input?.alpha ?? 0.025;
  const power = input?.power ?? 0.8;
  if ([x1, n1, x2, n2, margin, alpha, power].some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All inputs must be finite numbers." };
  }
  if (![x1, n1, x2, n2].every(Number.isInteger) || n1 < 2 || n2 < 2 || x1 < 0 || x1 > n1 || x2 < 0 || x2 > n2) {
    return { ok: false, error: "Require integer counts with n1, n2 >= 2 and 0 <= x_i <= n_i." };
  }
  if (alpha <= 0 || alpha >= 0.25 || power <= 0.5 || power >= 0.999) {
    return { ok: false, error: "Require alpha in (0, 0.25) and power in (0.5, 0.999)." };
  }
  if (metric === "risk-difference" && (margin <= 0 || margin >= 1)) {
    return { ok: false, error: "Risk difference margin must be in (0, 1)." };
  }
  if (metric === "risk-ratio" && (margin <= 0 || margin >= 1)) {
    return { ok: false, error: "Risk ratio NI margin must be in (0, 1), e.g., 0.80." };
  }

  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const zCrit = normalQuantile(1 - (hypothesis === "equivalence" ? alpha : alpha));
  const zBeta = normalQuantile(power);
  const mnCorr = Math.sqrt((n1 + n2) / (n1 + n2 - 1));

  let estimate = 0;
  let ciLo = 0;
  let ciHi = 0;
  let zStat = 0;
  let pValue = 1;
  let passes = false;
  let requiredPerArmN = 0;

  if (metric === "risk-difference") {
    estimate = p1 - p2;
    const adjZ = (d: number) => scoreZRd(x1, n1, x2, n2, d) / mnCorr;
    ciLo = bisectScore((d) => adjZ(d) - zCrit, -0.999, 0.999);
    ciHi = bisectScore((d) => adjZ(d) + zCrit, -0.999, 0.999);
    if (hypothesis === "non-inferiority") {
      zStat = scoreZRd(x1, n1, x2, n2, -margin);
      pValue = 1 - normalCdf(zStat);
      passes = pValue < alpha;
    } else {
      const zLo = scoreZRd(x1, n1, x2, n2, -margin);
      const zHi = -scoreZRd(x1, n1, x2, n2, margin);
      zStat = Math.min(zLo, zHi);
      pValue = 1 - normalCdf(zStat);
      passes = pValue < alpha;
    }
    const pBar = Math.max(0.01, Math.min(0.99, (p1 + p2) / 2));
    const num = (zCrit + zBeta) * Math.sqrt(2 * pBar * (1 - pBar));
    requiredPerArmN = Math.ceil((num * num) / (margin * margin));
  } else {
    if (p2 === 0) return { ok: false, error: "Control proportion p2 is 0; risk ratio is undefined." };
    estimate = p1 / p2;
    const adjZ = (r: number) => scoreZRr(x1, n1, x2, n2, r) / mnCorr;
    // Bisect on log(RR) over a wide bracket; the old [0.01, 20] bracket
    // silently truncated CIs for large/small risk ratios.
    ciLo = Math.exp(bisectScore((lr) => adjZ(Math.exp(lr)) - zCrit, -14, 14));
    ciHi = Math.exp(bisectScore((lr) => adjZ(Math.exp(lr)) + zCrit, -14, 14));
    if (hypothesis === "non-inferiority") {
      zStat = scoreZRr(x1, n1, x2, n2, margin);
      pValue = 1 - normalCdf(zStat);
      passes = pValue < alpha;
    } else {
      const upper = 1 / margin;
      const zLo = scoreZRr(x1, n1, x2, n2, margin);
      const zHi = -scoreZRr(x1, n1, x2, n2, upper);
      zStat = Math.min(zLo, zHi);
      pValue = 1 - normalCdf(zStat);
      passes = pValue < alpha;
    }
    const pBar = Math.max(1e-4, Math.min(0.9999, (p1 + p2) / 2));
    const num = (zCrit + zBeta) * Math.sqrt((1 - pBar) / pBar + (1 - pBar) / pBar);
    const den = Math.log(margin);
    requiredPerArmN = Math.ceil((num * num) / (den * den));
  }

  const ciPct = Math.round((1 - 2 * alpha) * 100);
  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Proportions (p1 / p2)", `${p1.toFixed(4)} / ${p2.toFixed(4)}`, `${x1}/${n1} vs ${x2}/${n2}`],
      [metric === "risk-difference" ? "Risk Difference" : "Risk Ratio", estimate.toFixed(4), `${ciPct}% MN CI [${ciLo.toFixed(4)}, ${ciHi.toFixed(4)}]`],
      ["FM score Z", zStat.toFixed(3), `p = ${pValue.toFixed(4)}`],
      ["Verdict", passes ? "PASS" : "FAIL", `${hypothesis} (margin=${margin})`],
      ["Est. N per arm", String(requiredPerArmN), `Power=${(power * 100).toFixed(0)}%, α=${alpha}`],
    ],
  };

  return { ok: true, metric, hypothesis, p1, p2, estimate, ciLo, ciHi, zStat, pValue, passes, requiredPerArmN, tableData };
}
