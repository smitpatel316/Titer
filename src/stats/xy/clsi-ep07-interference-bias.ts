// CLSI EP07 paired-difference interferent bias vs allowable d_max (Roadmap S2-281).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep07Pair {
  test: number;
  control: number;
}

export interface ClsiEp07Result {
  n: number;
  meanDiff: number;
  sdDiff: number;
  seDiff: number;
  ciLow: number;
  ciHigh: number;
  dMax: number;
  alpha: number;
  pointPass: boolean;
  ciPass: boolean;
  tableData: TableData;
}

export function parseEp07PairsText(raw: string): Result<{ pairs: Ep07Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 3) {
    return { ok: false, error: "Enter at least 3 paired rows: test, control." };
  }
  const pairs: Ep07Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 numeric values (test control).` };
    }
    const test = Number(parts[0]);
    const control = Number(parts[1]);
    if (!Number.isFinite(test) || !Number.isFinite(control)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ test, control });
  }
  return finiteOk({ ok: true, pairs });
}

export function computeClsiEp07InterferenceBias(input: {
  pairs: Ep07Pair[];
  dMax: number;
  alpha?: number;
}): Result<ClsiEp07Result> {
  const pairs = input?.pairs;
  const dMax = input?.dMax;
  const alpha = input?.alpha ?? 0.05;
  if (!Array.isArray(pairs) || pairs.length < 3) {
    return { ok: false, error: "Provide at least 3 paired (test, control) observations." };
  }
  if (!Number.isFinite(dMax) || dMax <= 0) {
    return { ok: false, error: "Allowable interference bias d_max must be finite and > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Significance level α must be strictly between 0 and 1." };
  }
  const diffs: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.test) || !Number.isFinite(p.control)) {
      return { ok: false, error: `Pair ${i + 1}: test and control values must be finite.` };
    }
    diffs.push(p.test - p.control);
  }
  const n = diffs.length;
  const meanDiff = diffs.reduce((s, v) => s + v, 0) / n;
  const varDiff = diffs.reduce((s, v) => s + (v - meanDiff) * (v - meanDiff), 0) / (n - 1);
  const sdDiff = Math.sqrt(varDiff);
  const seDiff = sdDiff / Math.sqrt(n);
  const tCrit = centralTQuantile(1 - alpha / 2, n - 1);
  const ciLow = meanDiff - tCrit * seDiff;
  const ciHigh = meanDiff + tCrit * seDiff;
  const pointPass = Math.abs(meanDiff) <= dMax;
  const ciPass = ciLow >= -dMax && ciHigh <= dMax;
  if (![meanDiff, sdDiff, seDiff, tCrit, ciLow, ciHigh].every(Number.isFinite)) {
    return { ok: false, error: "Bias/CI overflowed or alpha is too extreme to represent." };
  }
  const ciPctLabel = parseFloat(((1 - alpha) * 100).toPrecision(6)).toString();

  const tableData: TableData = {
    columns: ["CLSI EP07 Metric", "Value", "Verdict"],
    rows: [
      ["Pairs (n)", `${n}`, `α = ${alpha} (two-sided)`],
      ["Mean Bias (Test − Control)", meanDiff.toFixed(4), pointPass ? `PASS (|bias| ≤ ${dMax})` : `FAIL (|bias| > ${dMax})`],
      ["SD / SE of Differences", `${sdDiff.toFixed(4)} / ${seDiff.toFixed(4)}`, `df = ${n - 1}`],
      [`${ciPctLabel}% CI for Bias`, `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, ciPass ? "STRICT PASS (CI within ±d_max)" : "CI EXCEEDS ±d_max"],
    ],
  };

  return finiteOk({ ok: true, n, meanDiff, sdDiff, seDiff, ciLow, ciHigh, dMax, alpha, pointPass, ciPass, tableData });
}
