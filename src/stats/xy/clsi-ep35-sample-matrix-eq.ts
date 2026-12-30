// CLSI EP35 serum-vs-plasma sample matrix equivalence % bias CI (Roadmap S2-296).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep35Pair {
  alternate: number;
  reference: number;
}

export interface ClsiEp35Result {
  n: number;
  meanBiasPct: number;
  sdBiasPct: number;
  ciLowPct: number;
  ciHighPct: number;
  allowablePct: number;
  pointPass: boolean;
  ciPass: boolean;
  tableData: TableData;
}

export function parseEp35PairsText(raw: string): Result<{ pairs: Ep35Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired rows: alternateMatrix, referenceMatrix." };
  }
  const pairs: Ep35Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (alternate reference).` };
    }
    const alternate = Number(parts[0]);
    const reference = Number(parts[1]);
    if (!Number.isFinite(alternate) || !Number.isFinite(reference)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ alternate, reference });
  }
  return finiteOk({ ok: true, pairs });
}

export function computeClsiEp35SampleMatrixEq(input: {
  pairs: Ep35Pair[];
  allowablePct?: number;
  alpha?: number;
}): Result<ClsiEp35Result> {
  const pairs = input?.pairs;
  const allowablePct = input?.allowablePct ?? 5;
  const alpha = input?.alpha ?? 0.05;
  if (!Array.isArray(pairs) || pairs.length < 5) {
    return { ok: false, error: "Provide at least 5 paired matrix comparison observations." };
  }
  if (!Number.isFinite(allowablePct) || allowablePct <= 0) {
    return { ok: false, error: "Allowable matrix bias % must be finite and > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Significance level α must lie strictly in (0, 1)." };
  }
  const pctDiffs: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.alternate) || p.alternate < 0 || !Number.isFinite(p.reference) || p.reference <= 0) {
      return { ok: false, error: `Pair ${i + 1}: reference value must be > 0 and alternate must be finite and >= 0.` };
    }
    const pctDiff = ((p.alternate - p.reference) / p.reference) * 100;
    if (!Number.isFinite(pctDiff)) {
      return { ok: false, error: `Pair ${i + 1}: % difference is not finite (overflow).` };
    }
    pctDiffs.push(pctDiff);
  }
  const n = pctDiffs.length;
  const meanBiasPct = pctDiffs.reduce((s, v) => s + v, 0) / n;
  const varBias = pctDiffs.reduce((s, v) => s + (v - meanBiasPct) * (v - meanBiasPct), 0) / (n - 1);
  const sdBiasPct = Math.sqrt(varBias);
  const seBias = sdBiasPct / Math.sqrt(n);
  const tCrit = centralTQuantile(1 - alpha / 2, n - 1);
  const ciLowPct = meanBiasPct - tCrit * seBias;
  const ciHighPct = meanBiasPct + tCrit * seBias;
  if (![meanBiasPct, sdBiasPct, ciLowPct, ciHighPct].every(Number.isFinite)) {
    return { ok: false, error: "Bias CI is not finite (overflow or alpha too small)." };
  }
  const pointPass = Math.abs(meanBiasPct) <= allowablePct;
  const ciPass = ciLowPct >= -allowablePct && ciHighPct <= allowablePct;

  const tableData: TableData = {
    columns: ["CLSI EP35 Matrix Equivalence", "Value", "Verdict"],
    rows: [
      ["Pairs (n) / Allowable Bias", `${n} / ±${allowablePct}%`, `α = ${alpha}`],
      ["Mean % Bias (Alt − Ref)", `${meanBiasPct.toFixed(3)}%`, pointPass ? "POINT PASS" : "POINT FAIL"],
      ["SD of % Differences", `${sdBiasPct.toFixed(3)}%`, `df = ${n - 1}`],
      [`${((1 - alpha) * 100).toFixed(0)}% CI for % Bias`, `[${ciLowPct.toFixed(3)}%, ${ciHighPct.toFixed(3)}%]`, ciPass ? "EQUIVALENT" : "EXCEEDS LIMIT"],
    ],
  };

  return finiteOk({ ok: true, n, meanBiasPct, sdBiasPct, ciLowPct, ciHighPct, allowablePct, pointPass, ciPass, tableData });
}
