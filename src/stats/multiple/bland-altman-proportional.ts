// Bland-Altman Limits of Agreement with Proportional Bias (S2-131).
// Bias = mean(y - x), 95% limits of agreement bias +/- 1.96 SD(diff),
// plus the regression of difference on pair mean: a nonzero slope is
// proportional bias (the gap grows with magnitude), reported with its
// standard error, t statistic and the LoA at the observed mean level.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parsePairsText(
  text: string,
): { ok: true; xs: number[]; ys: number[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const xs: number[] = []; const ys: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must have exactly two numbers (method A, method B).` };
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) return { ok: false, error: `Row ${i + 1} contains non-finite numbers.` };
    xs.push(x); ys.push(y);
  }
  if (xs.length === 0) return { ok: false, error: "No valid pairs found." };
  return { ok: true, xs, ys };
}

export type BlandAltmanResult =
  | {
      ok: true; n: number; bias: number; sdDiff: number;
      loaLower: number; loaUpper: number;
      biasCiLower: number; biasCiUpper: number;
      pctWithinLoa: number;
      proportionalSlope: number; proportionalIntercept: number;
      slopeSe: number; slopeT: number; correlationDiffMean: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeBlandAltman(xs: number[], ys: number[]): BlandAltmanResult {
  if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length !== ys.length || xs.length < 5)
    return { ok: false, error: "At least 5 paired observations are required." };
  for (let i = 0; i < xs.length; i++)
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i]))
      return { ok: false, error: `Pair ${i + 1} is not finite.` };
  const n = xs.length;
  const diffs = ys.map((y, i) => y - xs[i]);
  const means = ys.map((y, i) => (y + xs[i]) / 2);
  const bias = diffs.reduce((s, v) => s + v, 0) / n;
  const meanLevel = means.reduce((s, v) => s + v, 0) / n;
  const sdDiff = Math.sqrt(diffs.reduce((s, v) => s + (v - bias) ** 2, 0) / (n - 1));
  if (!(sdDiff > 0))
    return { ok: false, error: "Differences have zero variance; limits of agreement are degenerate." };
  const loaLower = bias - 1.96 * sdDiff;
  const loaUpper = bias + 1.96 * sdDiff;
  const biasSe = sdDiff / Math.sqrt(n);
  const within = diffs.filter((d) => d >= loaLower && d <= loaUpper).length;
  // Proportional bias: OLS of difference on pair mean.
  let sxx = 0; let sxy = 0; let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (means[i] - meanLevel) ** 2;
    sxy += (means[i] - meanLevel) * (diffs[i] - bias);
    syy += (diffs[i] - bias) ** 2;
  }
  if (!(sxx > 0))
    return { ok: false, error: "Pair means have zero variance; proportional bias is undefined." };
  const slope = sxy / sxx;
  const intercept = bias - slope * meanLevel;
  const residSs = Math.max(syy - slope * sxy, 0);
  const slopeSe = Math.sqrt(residSs / (n - 2) / sxx);
  // Exact linear diff-on-mean (perfect proportional bias) is a real
  // result, not a refusal: SE 0, t = +/-Infinity (0 when slope is 0).
  const slopeT = slopeSe > 0 ? slope / slopeSe : (slope === 0 ? 0 : Number.POSITIVE_INFINITY * Math.sign(slope));
  const correlation = sxy / Math.sqrt(sxx * syy);
  const f = (v: number) => v.toPrecision(5);
  return {
    ok: true, n, bias, sdDiff, loaLower, loaUpper,
    biasCiLower: bias - 1.96 * biasSe, biasCiUpper: bias + 1.96 * biasSe,
    pctWithinLoa: (within / n) * 100,
    proportionalSlope: slope, proportionalIntercept: intercept,
    slopeSe, slopeT, correlationDiffMean: correlation,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Bias (mean B - A)", f(bias), `95% CI ${f(bias - 1.96 * biasSe)} to ${f(bias + 1.96 * biasSe)}`],
        ["SD of differences", f(sdDiff), `n = ${n} pairs`],
        ["95% limits of agreement", `${f(loaLower)} to ${f(loaUpper)}`, `${((within / n) * 100).toFixed(1)}% of pairs inside`],
        ["Proportional bias slope", f(slope), `diff on mean, SE ${f(slopeSe)}, t = ${Number.isFinite(slopeT) ? f(slopeT) : "inf (exact fit)"}`],
        ["Proportional bias intercept", f(intercept), `r(diff, mean) = ${f(correlation)}`],
      ],
    },
  };
}
