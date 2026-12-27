// Stratified 2x2 Cochran-Mantel-Haenszel (CMH), Robins-Breslow-Greenland CI & Woolf Homogeneity (Roadmap S2-51).
import { centralChiSquareCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface Stratified2x2Stratum {
  name: string;
  a: number;
  b: number;
  c: number;
  d: number;
}

export interface MantelHaenszelOptions {
  alpha?: number;
}

export interface StratumSummaryRow {
  name: string;
  a: number;
  b: number;
  c: number;
  d: number;
  n: number;
  or: number | null;
}

export interface MantelHaenszelResult {
  kStrata: number;
  totalN: number;
  alpha: number;
  orMh: number;
  orCiLow: number;
  orCiHigh: number;
  varLnOr: number;
  cmhChi2: number;
  cmhChi2Uncorrected: number;
  cmhP: number;
  woolfChi2: number;
  woolfDf: number;
  /** Strata with all margins > 0 that actually entered the Woolf test. */
  woolfStrata: number;
  woolfP: number;
  homogeneous: boolean;
  crudeOr: number | null;
  confoundingPct: number | null;
  strata: StratumSummaryRow[];
  table: TableData;
}

function fmtOr(v: number | null): string {
  if (v === null || Number.isNaN(v)) return "—";
  if (v === Infinity) return "∞";
  return v.toFixed(2);
}

export function runMantelHaenszel(
  input: Stratified2x2Stratum[],
  opts: MantelHaenszelOptions = {},
): MantelHaenszelResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(input) || input.length < 2) {
    return { error: "Mantel-Haenszel analysis requires at least 2 strata." };
  }

  let sumR = 0;
  let sumS = 0;
  let sumPR = 0;
  let sumPSQR = 0;
  let sumQS = 0;
  let sumDiff = 0;
  let sumVar = 0;
  let totA = 0;
  let totB = 0;
  let totC = 0;
  let totD = 0;
  let totalN = 0;

  const strata: StratumSummaryRow[] = [];
  const woolfY: number[] = [];
  const woolfW: number[] = [];

  for (let i = 0; i < input.length; i++) {
    const s = input[i]!;
    const name =
      (typeof s?.name === "string" ? s.name.trim() : "") || `Stratum ${i + 1}`;
    const { a, b, c, d } = s;
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d)) {
      return { error: `Stratum "${name}" contains a non-finite count.` };
    }
    if (a < 0 || b < 0 || c < 0 || d < 0) {
      return { error: `Stratum "${name}" counts must be non-negative.` };
    }
    if (![a, b, c, d].every((v) => Number.isInteger(v))) {
      return { error: `Stratum "${name}" counts must be whole numbers.` };
    }
    const n = a + b + c + d;
    if (n <= 1) {
      return { error: `Stratum "${name}" must have total count > 1.` };
    }

    const r = (a * d) / n;
    const sv = (b * c) / n;
    const p = (a + d) / n;
    const q = (b + c) / n;
    sumR += r;
    sumS += sv;
    sumPR += p * r;
    sumPSQR += p * sv + q * r;
    sumQS += q * sv;

    const n1 = a + b;
    const n0 = c + d;
    const m1 = a + c;
    const m0 = b + d;
    const expectedA = (n1 * m1) / n;
    const varA = (n1 * n0 * m1 * m0) / (n * n * (n - 1));
    sumDiff += a - expectedA;
    sumVar += varA;

    totA += a;
    totB += b;
    totC += c;
    totD += d;
    totalN += n;

    const stratumOr = b * c > 0 ? (a * d) / (b * c) : a * d > 0 ? Infinity : null;
    strata.push({ name, a, b, c, d, n, or: stratumOr });

    // Woolf test: strata with a zero margin carry no OR information and
    // must not enter (Haldane +0.5 would give them OR=1 with real weight).
    if (n1 === 0 || n0 === 0 || m1 === 0 || m0 === 0) continue;
    // Haldane +0.5 only on strata containing a zero cell
    const hasZero = a === 0 || b === 0 || c === 0 || d === 0;
    const ha = hasZero ? a + 0.5 : a;
    const hb = hasZero ? b + 0.5 : b;
    const hc = hasZero ? c + 0.5 : c;
    const hd = hasZero ? d + 0.5 : d;
    woolfY.push(Math.log((ha * hd) / (hb * hc)));
    woolfW.push(1 / (1 / ha + 1 / hb + 1 / hc + 1 / hd));
  }

  if (sumR <= 0 || sumS <= 0) {
    return { error: "Common Mantel-Haenszel odds ratio is undefined (zero numerator or denominator)." };
  }
  if (sumVar <= 0) {
    return { error: "Total Mantel-Haenszel variance is zero." };
  }

  const orMh = sumR / sumS;
  const varLnOr =
    sumPR / (2 * sumR * sumR) +
    sumPSQR / (2 * sumR * sumS) +
    sumQS / (2 * sumS * sumS);
  const zCrit = normalQuantile(1 - alpha / 2);
  const seLnOr = Math.sqrt(Math.max(0, varLnOr));
  const orCiLow = Math.exp(Math.log(orMh) - zCrit * seLnOr);
  const orCiHigh = Math.exp(Math.log(orMh) + zCrit * seLnOr);

  const absDiffCC = Math.max(0, Math.abs(sumDiff) - 0.5);
  const cmhChi2 = (absDiffCC * absDiffCC) / sumVar;
  const cmhChi2Uncorrected = (sumDiff * sumDiff) / sumVar;
  const cmhP = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(cmhChi2, 1)));

  // Woolf homogeneity test
  let sumW = 0;
  let sumWY = 0;
  for (let i = 0; i < woolfY.length; i++) {
    sumW += woolfW[i]!;
    sumWY += woolfW[i]! * woolfY[i]!;
  }
  const yBar = sumWY / sumW;
  let woolfChi2 = 0;
  for (let i = 0; i < woolfY.length; i++) {
    const d = woolfY[i]! - yBar;
    woolfChi2 += woolfW[i]! * d * d;
  }
  const woolfStrata = woolfY.length;
  const woolfDf = Math.max(0, woolfStrata - 1);
  const woolfP =
    woolfDf > 0
      ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(woolfChi2, woolfDf)))
      : 1;
  const homogeneous = woolfP >= alpha;

  const crudeOr =
    totB * totC > 0 ? (totA * totD) / (totB * totC) : totA * totD > 0 ? Infinity : null;
  const confoundingPct =
    crudeOr !== null && Number.isFinite(crudeOr)
      ? (Math.abs(crudeOr - orMh) / orMh) * 100
      : null;

  const rows: string[][] = strata.map((s) => [
    s.name,
    String(s.a),
    String(s.b),
    String(s.c),
    String(s.d),
    String(s.n),
    fmtOr(s.or),
  ]);
  rows.push([
    "Crude Pooled",
    String(totA),
    String(totB),
    String(totC),
    String(totD),
    String(totalN),
    fmtOr(crudeOr),
  ]);
  rows.push([
    "Mantel-Haenszel Common",
    "—",
    "—",
    "—",
    "—",
    String(totalN),
    `${orMh.toFixed(2)} [${orCiLow.toFixed(2)}, ${orCiHigh.toFixed(2)}]`,
  ]);

  const table: TableData = {
    columns: ["Stratum", "a", "b", "c", "d", "n", "OR"],
    rows,
  };

  return {
    kStrata: input.length,
    totalN,
    alpha,
    orMh,
    orCiLow,
    orCiHigh,
    varLnOr,
    cmhChi2,
    cmhChi2Uncorrected,
    cmhP,
    woolfChi2,
    woolfDf,
    woolfStrata,
    woolfP,
    homogeneous,
    crudeOr,
    confoundingPct,
    strata,
    table,
  };
}
