// Lilliefors (1967) normality test with Stephens (1974) modification (Roadmap S2-327).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";
import { normalCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseLillieforsSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 5) {
    return { ok: false, error: "Enter at least 5 finite observations." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

// Stephens (1974) Table 1A critical quantiles for K = D * (sqrt(n) - 0.01 + 0.85 / sqrt(n))
const STEPHENS_TABLE: ReadonlyArray<readonly [number, number]> = [
  [0.5, 1.0],
  [0.775, 0.15],
  [0.819, 0.1],
  [0.895, 0.05],
  [0.955, 0.025],
  [1.035, 0.01],
];

function stephensPValue(kStat: number): number {
  // Approximation ceiling: the table's first point is not an exact
  // p = 1; never report certainty from an interpolated table.
  if (kStat <= STEPHENS_TABLE[0][0]) return 0.9999;
  for (let i = 1; i < STEPHENS_TABLE.length; i++) {
    const [k0, p0] = STEPHENS_TABLE[i - 1];
    const [k1, p1] = STEPHENS_TABLE[i];
    if (kStat <= k1) {
      const frac = (kStat - k0) / (k1 - k0);
      return Math.exp(Math.log(p0) + frac * (Math.log(p1) - Math.log(p0)));
    }
  }
  const [kPrev, pPrev] = STEPHENS_TABLE[STEPHENS_TABLE.length - 2];
  const [kLast, pLast] = STEPHENS_TABLE[STEPHENS_TABLE.length - 1];
  const slope = (Math.log(pLast) - Math.log(pPrev)) / (kLast - kPrev);
  return Math.max(0, Math.min(0.01, Math.exp(Math.log(pLast) + slope * (kStat - kLast))));
}

export interface LillieforsResult {
  n: number;
  dStat: number;
  stephensK: number;
  dCrit05: number;
  pValue: number;
  tableData: TableData;
}

export function computeLillieforsKsNormal(input: {
  values: number[];
}): Result<LillieforsResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 5) {
    return { ok: false, error: "Provide at least 5 finite observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  // Centre on the first value and scale by the largest deviation
  // before forming moments: the raw mean/variance overflow at 1e200
  // scale (sd = Infinity, every z = 0, fabricated D ~ 0.5 rejection),
  // and an absolute sd <= 1e-15 pivot rejected distinct small-scale
  // data (e.g. values ~1e-16) as zero-variance.
  const ref = values[0];
  let devs = values.map((v) => v - ref);
  if (devs.some((d) => !Number.isFinite(d))) devs = values.map((v) => v / 2 - ref / 2);
  const devScale = devs.reduce((m, d) => Math.max(m, Math.abs(d)), 0);
  if (!(devScale > 0)) {
    return { ok: false, error: "Sample SD is zero; normality test is undefined." };
  }
  const scaled = devs.map((d) => d / devScale);
  const meanS = scaled.reduce((s, v) => s + v, 0) / n;
  const sdS = Math.sqrt(
    scaled.reduce((s, v) => s + (v - meanS) * (v - meanS), 0) / (n - 1));
  if (!(sdS > 0)) {
    return { ok: false, error: "Sample SD is zero; normality test is undefined." };
  }
  const sorted = [...scaled].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  let dStat = 0;
  for (let i = 0; i < n; i++) {
    const phi = normalCdf((sorted[i] - meanS) / sdS);
    const dPlus = Math.abs((i + 1) / n - phi);
    const dMinus = Math.abs(phi - i / n);
    if (dPlus > dStat) dStat = dPlus;
    if (dMinus > dStat) dStat = dMinus;
  }
  const factor = Math.sqrt(n) - 0.01 + 0.85 / Math.sqrt(n);
  const stephensK = dStat * factor;
  const dCrit05 = 0.895 / factor;
  const pValue = stephensPValue(stephensK);

  const tableData: TableData = {
    columns: ["Lilliefors Normality Metric", "Value", "Note"],
    rows: [
      ["Sample Size (n)", String(n), "Estimated μ and s"],
      ["Lilliefors D / D_crit(0.05)", `${dStat.toFixed(4)} / ${dCrit05.toFixed(4)}`, "Stephens (1974) Table 1A"],
      ["Modified K", stephensK.toFixed(4), "D·(√n - 0.01 + 0.85/√n)"],
      ["Approx. p-value", pValue < 1e-4 ? "< 0.0001" : pValue.toFixed(4), pValue < 0.05 ? "Reject normality (α=0.05)" : "Consistent with normal"],
    ],
  };

  return finiteOk({ ok: true, n, dStat, stephensK, dCrit05, pValue, tableData });
}
