// Cohen (1988) w chi-square goodness-of-fit effect size & non-centrality parameter (Roadmap S2-501).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseCohenWPairedText(raw: string): Result<{ p0: number[]; p1: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter at least 2 category rows: p0 p1 (null and alternative proportions)." };
  if (lines.length > 200) return { ok: false, error: "At most 200 categories supported." };
  const p0: number[] = [];
  const p1: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (cols.length !== 2) return { ok: false, error: `Row ${i + 1} must have 2 numbers: p0 p1.` };
    const a = strictNum(cols[0]);
    const b = strictNum(cols[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, error: `Row ${i + 1} contains a non-finite number.` };
    p0.push(a);
    p1.push(b);
  }
  return { ok: true, p0, p1 };
}

export interface CohenWChiEffectInput {
  p0: number[];
  p1: number[];
  sampleSizeN: number;
}

export interface CohenWChiEffectResult {
  categories: number;
  df: number;
  sampleSizeN: number;
  cohenW: number;
  wSquared: number | null;
  noncentralityLambda: number | null;
  magnitudeBand: string;
  tableData: TableData;
}

export function computeCohenWChiEffect(input: CohenWChiEffectInput): Result<CohenWChiEffectResult> {
  const { p0, p1, sampleSizeN } = input;
  if (!Array.isArray(p0) || !Array.isArray(p1) || p0.length < 2 || p0.length !== p1.length || p0.length > 200) {
    return { ok: false, error: "p0 and p1 must be equal-length arrays of 2 to 200 probabilities." };
  }
  if (!Number.isInteger(sampleSizeN) || sampleSizeN < 1 || sampleSizeN > 1e9) {
    return { ok: false, error: "sampleSizeN must be an integer >= 1." };
  }
  let sum0 = 0;
  let sum1 = 0;
  for (let i = 0; i < p0.length; i++) {
    if (!Number.isFinite(p0[i]) || p0[i] <= 0 || p0[i] >= 1) {
      return { ok: false, error: `Null probability p0[${i + 1}] must be strictly in (0, 1).` };
    }
    if (!Number.isFinite(p1[i]) || p1[i] < 0 || p1[i] > 1) {
      return { ok: false, error: `Alternative probability p1[${i + 1}] must be in [0, 1].` };
    }
    sum0 += p0[i];
    sum1 += p1[i];
  }
  if (Math.abs(sum0 - 1) > 1e-3) return { ok: false, error: `Null probabilities p0 sum to ${sum0.toFixed(4)}; must sum to 1.` };
  if (Math.abs(sum1 - 1) > 1e-3) return { ok: false, error: `Alternative probabilities p1 sum to ${sum1.toFixed(4)}; must sum to 1.` };

  // Sweep210: w via per-category |d|/sqrt(q0) terms scaled by their max.
  // (d*d)/q0 overflowed for q0 ~ 1e-320 even though w ~ 1e160 is
  // representable; w^2 and lambda are null when they overflow.
  const terms: number[] = [];
  let maxTerm = 0;
  for (let i = 0; i < p0.length; i++) {
    const q0 = p0[i] / sum0;
    const q1 = p1[i] / sum1;
    const t = Math.abs(q1 - q0) / Math.sqrt(q0);
    terms.push(t);
    if (t > maxTerm) maxTerm = t;
  }
  let cohenW = 0;
  if (maxTerm > 0) {
    let acc = 0;
    for (const t of terms) acc += (t / maxTerm) * (t / maxTerm);
    cohenW = maxTerm * Math.sqrt(acc);
  }
  const wSqRaw = cohenW * cohenW;
  const wSquared = Number.isFinite(wSqRaw) ? wSqRaw : null;
  const lambdaRaw = Math.sqrt(sampleSizeN) * cohenW;
  const noncentralityLambda = Number.isFinite(lambdaRaw * lambdaRaw) ? lambdaRaw * lambdaRaw : null;
  const df = p0.length - 1;
  const magnitudeBand = cohenW >= 0.50
    ? "Large (w >= 0.50)"
    : cohenW >= 0.30
      ? "Medium (0.30 <= w < 0.50)"
      : cohenW >= 0.10
        ? "Small (0.10 <= w < 0.30)"
        : "Negligible (w < 0.10)";

  return finiteOk({
    ok: true,
    categories: p0.length,
    df,
    sampleSizeN,
    cohenW,
    wSquared,
    noncentralityLambda,
    magnitudeBand,
    tableData: {
      columns: ["Cohen w Goodness-of-Fit Metric", "Value", "Notes"],
      rows: [
        ["Categories (k) / df", `${String(p0.length)} / ${String(df)}`, "Multinomial goodness-of-fit"],
        ["Cohen's w", cohenW.toFixed(4), magnitudeBand],
        ["w^2 (sum (p1 - p0)^2 / p0)", wSquared === null ? "undefined (overflow)" : wSquared.toFixed(4), "Per-observation chi-square divergence"],
        ["Sample size (N)", String(sampleSizeN), "Planned or observed N"],
        ["Non-centrality lambda (N * w^2)", noncentralityLambda === null ? "undefined (overflow)" : noncentralityLambda.toFixed(4), "Implied chi-square non-centrality parameter"],
      ],
    },
  });
}
