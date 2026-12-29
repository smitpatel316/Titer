// Youden Index / Diagnostic Threshold Sweep (Roadmap S2-132).
// Sweeps every midpoint threshold between observed scores (positive =
// score >= threshold), reporting sensitivity, specificity and Youden
// J = sens + spec - 1, the J-optimal threshold, and the Mann-Whitney
// AUC (ties count one half).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseScoresText(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const parts = text.split(/[,\s;\t]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const values: number[] = [];
  for (const p of parts) {
    const v = parseStrictFinite(p);
    if (v === null) return { ok: false, error: `Invalid number "${p}" in scores.` };
    values.push(v);
  }
  if (values.length === 0) return { ok: false, error: "No valid scores found." };
  return { ok: true, values };
}

export type YoudenResult =
  | {
      ok: true; nPositive: number; nNegative: number; auc: number;
      bestThreshold: number; sensitivity: number; specificity: number;
      youdenJ: number; ppv: number | null; npv: number | null;
      sweep: Array<{ threshold: number; sensitivity: number; specificity: number; youdenJ: number }>;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeYoudenThreshold(positive: number[], negative: number[]): YoudenResult {
  if (!Array.isArray(positive) || positive.length < 3)
    return { ok: false, error: "At least 3 positive-case scores are required." };
  if (!Array.isArray(negative) || negative.length < 3)
    return { ok: false, error: "At least 3 negative-case scores are required." };
  for (const [label, arr] of [["Positive", positive], ["Negative", negative]] as const)
    for (let i = 0; i < arr.length; i++)
      if (!Number.isFinite(arr[i])) return { ok: false, error: `${label} score ${i + 1} is not finite.` };
  // AUC by Mann-Whitney U with tie halves.
  let u = 0;
  for (const p of positive) for (const q of negative) u += p > q ? 1 : p === q ? 0.5 : 0;
  const auc = u / (positive.length * negative.length);
  const unique = [...new Set([...positive, ...negative])].sort((a, b) => a - b);
  // Stable midpoints (sweep-186): v + (next - v)/2 overflows to Infinity
  // for opposite-sign extremes (-1e308 vs 1e308, true midpoint 0), and the
  // endpoint gaps overflow likewise; clamp endpoints to the finite range.
  const loGap = unique.length > 1 ? unique[1] / 2 - unique[0] / 2 : 0;
  const hiGap = unique.length > 1 ? unique[unique.length - 1] / 2 - unique[unique.length - 2] / 2 : 0;
  const thresholds = [
    Math.max(-Number.MAX_VALUE, unique[0] - loGap),
    ...unique.slice(0, -1).map((v, i) => v / 2 + unique[i + 1] / 2),
    Math.min(Number.MAX_VALUE, unique[unique.length - 1] + hiGap),
  ];
  const sweep = thresholds.map((threshold) => {
    const tp = positive.filter((v) => v >= threshold).length;
    const tn = negative.filter((v) => v < threshold).length;
    const sensitivity = tp / positive.length;
    const specificity = tn / negative.length;
    return { threshold, sensitivity, specificity, youdenJ: sensitivity + specificity - 1 };
  });
  let best = sweep[0];
  for (const row of sweep) if (row.youdenJ > best.youdenJ) best = row;
  const tp = positive.filter((v) => v >= best.threshold).length;
  const fn = positive.length - tp;
  const tn = negative.filter((v) => v < best.threshold).length;
  const fp = negative.length - tn;
  const f = (v: number) => v.toFixed(4);
  return {
    ok: true, nPositive: positive.length, nNegative: negative.length, auc,
    bestThreshold: best.threshold, sensitivity: best.sensitivity,
    specificity: best.specificity, youdenJ: best.youdenJ,
    ppv: tp + fp > 0 ? tp / (tp + fp) : null,
    npv: tn + fn > 0 ? tn / (tn + fn) : null,
    sweep,
    tableData: {
      columns: ["Threshold", "Sensitivity", "Specificity", "Youden J"],
      rows: sweep.map((r) => [r.threshold.toPrecision(5), f(r.sensitivity), f(r.specificity), f(r.youdenJ)]),
    },
  };
}
