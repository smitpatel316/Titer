// Effective sample size of a weighted sample: ESS = (sum w)^2 /
// sum w^2, design effect and weight dispersion (Roadmap S2-257).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseWeightsText(raw: string): Result<{ weights: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const weights: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^weight$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 1 || !Number.isFinite(Number(parts[0])) || /^[+-]?(nan|inf)/i.test(parts[0]))
      return { ok: false, error: `Row ${i + 1} must be one finite weight.` };
    weights.push(Number(parts[0]));
  }
  if (weights.length < 2) return { ok: false, error: "Provide at least 2 weights." };
  return { ok: true, weights };
}
export interface EssResult {
  n: number; ess: number; designEffect: number;
  weightCv: number; maxSharePct: number; tableData: TableData;
}
export function computeEffectiveSampleSize(input: { weights: number[] }): Result<EssResult> {
  const weights = input?.weights;
  if (!Array.isArray(weights) || weights.length < 2)
    return { ok: false, error: "Provide at least 2 weights." };
  if (weights.length > 50000) return { ok: false, error: "At most 50000 weights are supported." };
  if (weights.some((v) => !Number.isFinite(v) || v < 0))
    return { ok: false, error: "Weights must be non-negative." };
  const scale = weights.reduce((a, v) => Math.max(a, v), 0);
  if (!(scale > 0)) return { ok: false, error: "At least one weight must be positive." };
  const w = weights.map((v) => v / scale);
  const n = w.length;
  const sum = w.reduce((a, b) => a + b, 0);
  const sumSq = w.reduce((a, v) => a + v * v, 0);
  const ess = (sum * sum) / sumSq;
  const designEffect = n / ess;
  const mean = sum / n;
  const sd = Math.sqrt(w.reduce((a, v) => a + (v - mean) ** 2, 0) / n);
  const weightCv = mean > 0 ? sd / mean : 0;
  const maxSharePct = 100 / sum;
  if (![ess, designEffect, weightCv, maxSharePct].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n, ess, designEffect, weightCv, maxSharePct, tableData: {
    columns: ["Effective sample size (weights)", "Value"],
    rows: [["Weights", String(n)],
      ["Effective sample size", ess.toPrecision(5)],
      ["Design effect (n / ESS)", designEffect.toPrecision(4)],
      ["Weight CV", weightCv.toPrecision(4)],
      ["Largest weight share %", maxSharePct.toPrecision(4)],
      ["Note", "ESS = (sum w)^2 / sum w^2; equal weights give ESS = n"]],
  } };
}
