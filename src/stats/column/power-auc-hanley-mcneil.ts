// Hanley-McNeil (1982) single-classifier AUC sample size vs null AUC0 (Roadmap S2-297).
import type { TableData } from "../../store/types";
import { normalQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PowerAucHanleyMcneilResult {
  nPos: number;
  nNeg: number;
  nTotal: number;
  seNull: number;
  seAlt: number;
  achievedDiff: number;
  tableData: TableData;
}

function hanleyMcNeilVariance(auc: number, nPos: number, nNeg: number): number {
  const q1 = auc / (2 - auc);
  const q2 = (2 * auc * auc) / (1 + auc);
  const num =
    auc * (1 - auc) +
    (nPos - 1) * (q1 - auc * auc) +
    (nNeg - 1) * (q2 - auc * auc);
  return num / (nPos * nNeg);
}

export function computePowerAucHanleyMcneil(input: {
  auc0?: number;
  auc1: number;
  ratio?: number; // nNeg / nPos
  alpha?: number;
  power?: number;
  twoSided?: boolean;
}): Result<PowerAucHanleyMcneilResult> {
  const auc0 = input?.auc0 ?? 0.5;
  const auc1 = input?.auc1;
  const ratio = input?.ratio ?? 1;
  const alpha = input?.alpha ?? 0.05;
  const power = input?.power ?? 0.8;
  const twoSided = input?.twoSided ?? true;

  if (!Number.isFinite(auc0) || auc0 < 0.5 || auc0 >= 1) {
    return { ok: false, error: "Null AUC₀ must be finite in [0.5, 1)." };
  }
  if (!Number.isFinite(auc1) || auc1 <= auc0 || auc1 >= 1) {
    return { ok: false, error: "Expected AUC₁ must be finite with AUC₀ < AUC₁ < 1." };
  }
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) {
    return { ok: false, error: "Allocation ratio (nNeg / nPos) must be in (0, 100]." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Significance level α must lie in (0, 0.5)." };
  }
  if (!Number.isFinite(power) || power <= 0.5 || power >= 0.9999) {
    return { ok: false, error: "Target power must lie in (0.5, 0.9999)." };
  }

  const zAlpha = normalQuantile(twoSided ? 1 - alpha / 2 : 1 - alpha);
  const zBeta = normalQuantile(power);
  const delta = auc1 - auc0;

  const meets = (nPos: number): boolean => {
    const nNeg = Math.max(5, Math.ceil(ratio * nPos));
    const se0 = Math.sqrt(hanleyMcNeilVariance(auc0, nPos, nNeg));
    const se1 = Math.sqrt(hanleyMcNeilVariance(auc1, nPos, nNeg));
    return zAlpha * se0 + zBeta * se1 <= delta;
  };

  let lo = 5;
  let hi = 10;
  const MAX_N = 1_000_000;
  while (hi < MAX_N && !meets(hi)) {
    lo = hi;
    hi *= 2;
  }
  if (!meets(hi)) {
    return { ok: false, error: "Required sample size exceeds 1,000,000 positive cases." };
  }
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (meets(mid)) hi = mid;
    else lo = mid + 1;
  }
  const nPos = lo;
  const nNeg = Math.max(5, Math.ceil(ratio * nPos));
  const nTotal = nPos + nNeg;
  const seNull = Math.sqrt(hanleyMcNeilVariance(auc0, nPos, nNeg));
  const seAlt = Math.sqrt(hanleyMcNeilVariance(auc1, nPos, nNeg));
  const achievedDiff = zAlpha * seNull + zBeta * seAlt;

  const tableData: TableData = {
    columns: ["Hanley-McNeil AUC Sample Size", "Value", "Note"],
    rows: [
      ["Positive / Negative Cases", `${nPos} / ${nNeg}`, `ratio = ${ratio}`],
      ["Total Sample Size (N)", String(nTotal), `${twoSided ? "two-sided" : "one-sided"} α=${alpha}, power=${(power * 100).toFixed(1)}%`],
      ["Null AUC₀ / Expected AUC₁", `${auc0.toFixed(4)} / ${auc1.toFixed(4)}`, `Δ = ${delta.toFixed(4)}`],
      ["SE(AUC₀) / SE(AUC₁)", `${seNull.toFixed(6)} / ${seAlt.toFixed(6)}`, `min Δ = ${achievedDiff.toFixed(6)}`],
    ],
  };

  return finiteOk({ ok: true, nPos, nNeg, nTotal, seNull, seAlt, achievedDiff, tableData });
}
