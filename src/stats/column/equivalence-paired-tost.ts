// Paired Equivalence TOST (Difference & Log-Ratio GMR Scales) (Roadmap S2-181).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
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
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const p = 0.5 * betaInc(x, df / 2, 0.5);
  return t >= 0 ? 1 - p : p;
}

function tInv(p: number, df: number): number {
  if (p <= 0.5) return -tInv(1 - p, df);
  let lo = 0; let hi = 2;
  while (tCdf(hi, df) < p && hi < 1e6) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export interface PairedTostRow {
  ref: number;
  test: number;
}

export function parsePairedTostText(text: string): Result<{ pairs: PairedTostRow[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pairs: PairedTostRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1}: expected 2 columns (ref, test).` };
    if (i === 0 && parseStrictFinite(parts[0]) === null && parseStrictFinite(parts[1]) === null) continue;
    const ref = parseStrictFinite(parts[0]);
    const test = parseStrictFinite(parts[1]);
    if (ref === null || test === null) return { ok: false, error: `Row ${i + 1}: ref and test must be finite numbers.` };
    pairs.push({ ref, test });
  }
  if (pairs.length < 3) return { ok: false, error: "Need at least 3 paired observations." };
  return { ok: true, pairs };
}

export interface PairedTostResult {
  scale: "difference" | "ratio";
  n: number;
  estimate: number;
  ci90Lo: number;
  ci90Hi: number;
  pLower: number;
  pUpper: number;
  pTost: number;
  equivalent: boolean;
  tableData: TableData;
}

export function computePairedTost(input: {
  pairs: PairedTostRow[];
  scale?: string;
  boundLow?: number;
  boundHigh?: number;
  alpha?: number;
}): Result<PairedTostResult> {
  const { pairs, scale = "difference", alpha = 0.05 } = input ?? {};
  if (scale !== "difference" && scale !== "ratio") {
    return { ok: false, error: "scale must be one of difference, ratio." };
  }
  if (!Array.isArray(pairs) || pairs.length < 3) return { ok: false, error: "Need at least 3 pairs." };
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return { ok: false, error: "alpha must be in (0, 0.5)." };
  for (const p of pairs) {
    if (!Number.isFinite(p.ref) || !Number.isFinite(p.test)) return { ok: false, error: "All values must be finite." };
    if (scale === "ratio" && (p.ref <= 0 || p.test <= 0)) return { ok: false, error: "Ratio scale requires all ref and test values > 0." };
  }

  const lo = input.boundLow ?? (scale === "ratio" ? 0.8 : -1.0);
  const hi = input.boundHigh ?? (scale === "ratio" ? 1.25 : 1.0);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) return { ok: false, error: "Require finite boundLow < boundHigh." };
  if (scale === "ratio" && lo <= 0) return { ok: false, error: "Ratio equivalence bounds must be > 0." };

  const d = pairs.map((p) => (scale === "ratio" ? Math.log(p.test / p.ref) : p.test - p.ref));
  const deltaLo = scale === "ratio" ? Math.log(lo) : lo;
  const deltaHi = scale === "ratio" ? Math.log(hi) : hi;
  const n = d.length;
  const df = n - 1;
  const meanD = d.reduce((a, b) => a + b, 0) / n;
  const varD = d.reduce((s, x) => s + (x - meanD) ** 2, 0) / df;
  const se = Math.sqrt(varD / n);
  if (se === 0) return { ok: false, error: "Paired differences have zero variance." };

  const tLower = (meanD - deltaLo) / se;
  const tUpper = (meanD - deltaHi) / se;
  const pLower = 1 - tCdf(tLower, df);
  const pUpper = tCdf(tUpper, df);
  const pTost = Math.max(pLower, pUpper);
  const tCrit = tInv(1 - alpha, df);
  const rawLo = meanD - tCrit * se;
  const rawHi = meanD + tCrit * se;
  const estimate = scale === "ratio" ? Math.exp(meanD) : meanD;
  const ci90Lo = scale === "ratio" ? Math.exp(rawLo) : rawLo;
  const ci90Hi = scale === "ratio" ? Math.exp(rawHi) : rawHi;
  const equivalent = pTost < alpha;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      [scale === "ratio" ? "GMR (Test / Ref)" : "Mean diff (Test − Ref)", estimate.toFixed(4), `n = ${n}`],
      [`${((1 - 2 * alpha) * 100).toFixed(0)}% CI`, `[${ci90Lo.toFixed(4)}, ${ci90Hi.toFixed(4)}]`, `Bounds [${lo}, ${hi}]`],
      ["TOST p-value", pTost < 0.0001 ? "<0.0001" : pTost.toFixed(4), equivalent ? "Equivalent" : "Not equivalent"],
    ],
  };

  return { ok: true, scale, n, estimate, ci90Lo, ci90Hi, pLower, pUpper, pTost, equivalent, tableData };
}
