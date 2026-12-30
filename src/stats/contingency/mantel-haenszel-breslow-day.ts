// Breslow-Day-Tarone test of odds-ratio homogeneity across K >= 2 2x2 strata (Roadmap S2-277).
import type { TableData } from "../../store/types";
import { regularizedIncompleteGammaQ } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Stratum2x2 {
  name?: string;
  a: number;
  b: number;
  c: number;
  d: number;
}

export interface BreslowDayResult {
  kStrata: number;
  orMh: number;
  bdChi2: number;
  taroneChi2: number;
  df: number;
  pValue: number;
  taronePValue: number;
  homogeneous: boolean;
  tableData: TableData;
}

function parseStrictNonNegInt(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function parseStrata2x2Text(raw: string): Result<{ strata: Stratum2x2[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 strata, one per line: a, b, c, d (or label, a, b, c, d)." };
  }
  const strata: Stratum2x2[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 4 && parts.length !== 5) {
      return { ok: false, error: `Line ${i + 1}: expected 4 non-negative integers (a b c d) or label + 4 integers.` };
    }
    const offset = parts.length === 5 ? 1 : 0;
    const name = offset === 1 ? parts[0] : `Stratum ${i + 1}`;
    const a = parseStrictNonNegInt(parts[offset]);
    const b = parseStrictNonNegInt(parts[offset + 1]);
    const c = parseStrictNonNegInt(parts[offset + 2]);
    const d = parseStrictNonNegInt(parts[offset + 3]);
    if (a === null || b === null || c === null || d === null) {
      return { ok: false, error: `Line ${i + 1}: counts must be non-negative integers.` };
    }
    strata.push({ name, a, b, c, d });
  }
  return finiteOk({ ok: true, strata });
}

function expectedCellA(n1: number, n2: number, m1: number, orMh: number): number | null {
  const lo = Math.max(0, m1 - n2);
  const hi = Math.min(n1, m1);
  if (Math.abs(orMh - 1) < 1e-12) {
    return (n1 * m1) / (n1 + n2);
  }
  const A = 1 - orMh;
  const B = n2 - m1 + orMh * (n1 + m1);
  const C = -orMh * n1 * m1;
  const disc = B * B - 4 * A * C;
  if (!Number.isFinite(disc) || disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const r1 = (-B + sqrtD) / (2 * A);
  const r2 = (-B - sqrtD) / (2 * A);
  const eps = 1e-9;
  const in1 = r1 >= lo - eps && r1 <= hi + eps;
  const in2 = r2 >= lo - eps && r2 <= hi + eps;
  if (in1 && !in2) return Math.min(hi, Math.max(lo, r1));
  if (in2 && !in1) return Math.min(hi, Math.max(lo, r2));
  if (in1 && in2) {
    const mid = (lo + hi) / 2;
    return Math.abs(r1 - mid) <= Math.abs(r2 - mid)
      ? Math.min(hi, Math.max(lo, r1))
      : Math.min(hi, Math.max(lo, r2));
  }
  return null;
}

export function computeMantelHaenszelBreslowDay(input: { strata: Stratum2x2[] }): Result<BreslowDayResult> {
  const strata = input?.strata;
  if (!Array.isArray(strata) || strata.length < 2) {
    return { ok: false, error: "Provide at least 2 valid 2×2 strata." };
  }
  let num = 0;
  let den = 0;
  const margins: { a: number; n1: number; n2: number; m1: number; m2: number; name: string }[] = [];
  for (let i = 0; i < strata.length; i++) {
    const { a, b, c, d, name } = strata[i] ?? ({} as Stratum2x2);
    if ([a, b, c, d].some((v) => !Number.isInteger(v) || v < 0)) {
      return { ok: false, error: `Stratum ${i + 1}: counts a, b, c, d must be non-negative integers.` };
    }
    const n1 = a + b;
    const n2 = c + d;
    const m1 = a + c;
    const m2 = b + d;
    const n = n1 + n2;
    if (n === 0 || n1 === 0 || n2 === 0 || m1 === 0 || m2 === 0) {
      return { ok: false, error: `Stratum ${i + 1}: row and column margins must be positive.` };
    }
    num += (a * d) / n;
    den += (b * c) / n;
    margins.push({ a, n1, n2, m1, m2, name: name || `Stratum ${i + 1}` });
  }
  if (num <= 0 || den <= 0 || !Number.isFinite(num / den)) {
    return { ok: false, error: "Mantel-Haenszel common odds ratio is undefined (zero cross-product sum)." };
  }
  const orMh = num / den;

  let bdChi2 = 0;
  let sumDiff = 0;
  let sumVar = 0;
  const rows: string[][] = [];
  for (const m of margins) {
    const eA = expectedCellA(m.n1, m.n2, m.m1, orMh);
    if (eA === null) {
      return { ok: false, error: `Failed to solve expected cell count for ${m.name}.` };
    }
    const eB = m.n1 - eA;
    const eC = m.m1 - eA;
    const eD = m.n2 - eC;
    if (eA <= 0 || eB <= 0 || eC <= 0 || eD <= 0) {
      return { ok: false, error: `Degenerate expected cell in ${m.name}.` };
    }
    const v = 1 / (1 / eA + 1 / eB + 1 / eC + 1 / eD);
    const diff = m.a - eA;
    bdChi2 += (diff * diff) / v;
    sumDiff += diff;
    sumVar += v;
    rows.push([m.name, `${m.a} (exp ${eA.toFixed(2)})`, `${v.toFixed(3)}`]);
  }
  const taroneChi2 = Math.max(0, bdChi2 - (sumDiff * sumDiff) / sumVar);
  if (![bdChi2, taroneChi2].every(Number.isFinite)) {
    return { ok: false, error: "Breslow-Day statistic overflowed (counts too large to represent)." };
  }
  const df = strata.length - 1;
  const pValue = regularizedIncompleteGammaQ(df / 2, bdChi2 / 2);
  const taronePValue = regularizedIncompleteGammaQ(df / 2, taroneChi2 / 2);
  const homogeneous = taronePValue >= 0.05;
  const fmtP = (p: number) => (p === 0 ? "<1e-300" : p < 0.0001 ? p.toExponential(2) : p.toFixed(4));

  const tableData: TableData = {
    columns: ["Metric / Stratum", "Observed / Stat", "Variance / p-value"],
    rows: [
      ["MH Common OR", orMh.toFixed(4), `df = ${df}`],
      ["Breslow-Day χ²", bdChi2.toFixed(4), `p = ${fmtP(pValue)}`],
      ["Breslow-Day-Tarone χ²", taroneChi2.toFixed(4), `p = ${fmtP(taronePValue)}`],
      ["Homogeneity (α=0.05)", homogeneous ? "Consistent ORs" : "Heterogeneous ORs", `${strata.length} strata`],
      ...rows,
    ],
  };

  return finiteOk({
    ok: true,
    kStrata: strata.length,
    orMh,
    bdChi2,
    taroneChi2,
    df,
    pValue,
    taronePValue,
    homogeneous,
    tableData,
  });
}
