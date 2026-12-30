// von Neumann / Abbe successive-difference ratio test (Roadmap S2-321).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseAbbeSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 5) {
    return { ok: false, error: "Enter at least 5 ordered finite observations." };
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

export interface AbbeResult {
  n: number;
  eta: number;
  abbeR: number;
  varianceEta: number;
  zScore: number;
  pValue: number;
  tableData: TableData;
}

export function computeAbbeVonNeumannRatio(input: {
  values: number[];
}): Result<AbbeResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 5) {
    return { ok: false, error: "Provide at least 5 ordered finite observations." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  // Sweep195: eta is scale invariant, but the absolute ss <= 1e-15
  // pivot rejected dispersed tiny-scale series (1e-9 scale) as
  // "variance zero", and unscaled squares overflow at 1e308.
  // Centre on the first value and scale by the largest deviation.
  const scale = values.reduce((mx, v) => Math.max(mx, Math.abs(v)), 0);
  if (scale === 0) {
    return { ok: false, error: "Series variance is zero; drift ratio is undefined." };
  }
  const scaled = values.map((v) => v / scale);
  const mean = scaled.reduce((s, v) => s + v, 0) / n;
  let ss = 0;
  for (const v of scaled) ss += (v - mean) * (v - mean);
  if (ss <= 0) {
    return { ok: false, error: "Series variance is zero; drift ratio is undefined." };
  }
  let mssd = 0;
  for (let i = 0; i < n - 1; i++) {
    const d = scaled[i + 1] - scaled[i];
    mssd += d * d;
  }
  const eta = mssd / ss;
  const abbeR = eta / 2;
  const varianceEta = (4 * (n - 2)) / ((n - 1) * (n + 1));
  const zScore = (eta - 2) / Math.sqrt(varianceEta);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zScore)))));

  const tableData: TableData = {
    columns: ["Abbe / von Neumann Metric", "Value", "Note"],
    rows: [
      ["Series Length (n)", String(n), "Ordered observations"],
      ["von Neumann η / Abbe R", `${eta.toFixed(4)} / ${abbeR.toFixed(4)}`, "η≈2 (R≈1) under independence"],
      ["Normal z-score", zScore.toFixed(4), `Var(η) = ${varianceEta.toFixed(4)}`],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject independence (α=0.05)" : "No significant drift"],
    ],
  };

  return finiteOk({ ok: true, n, eta, abbeR, varianceEta, zScore, pValue, tableData });
}
