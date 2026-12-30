// Tsallis non-extensive discrete entropy (Roadmap S2-357).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseTsallisText(raw: string): Result<{ weights: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const weights: number[] = [];
  for (const t of toks) { const v = Number(t); if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` }; weights.push(v); }
  return { ok: true, weights };
}
export function computeTsallisEntropyDiscrete(input: { weights: number[]; q?: number }): Result<{
  sqNats: number; sqMax: number; normalized: number; tableData: TableData;
}> {
  const weights = input?.weights; const q = input?.q ?? 1.5;
  if (!Array.isArray(weights) || weights.length < 2 || weights.some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  if (!Number.isFinite(q) || q <= 0) return { ok: false, error: "Entropic index q must be finite and > 0." };
  const mw = weights.reduce((m, v) => Math.max(m, v), 0);
  if (mw <= 0) return { ok: false, error: "Total weight must be > 0." };
  const total = weights.reduce((s, v) => s + v / mw, 0);
  const probs = weights.map((v) => v / mw / total).filter((p) => p > 0);
  const k = weights.length;
  let sqNats = 0, sqMax = 0;
  if (Math.abs(q - 1) < 1e-6) {
    for (const p of probs) sqNats -= p * Math.log(p);
    sqMax = Math.log(k);
  } else {
    let s = 0; for (const p of probs) s += Math.pow(p, q);
    sqNats = (1 - s) / (q - 1);
    sqMax = (1 - Math.pow(k, 1 - q)) / (q - 1);
  }
  const normalized = sqMax > 0 ? Math.min(1, Math.max(0, sqNats / sqMax)) : 0;
  return finiteOk({ ok: true, sqNats, sqMax, normalized, tableData: {
    columns: ["Tsallis Entropy Metric", "Value", "Notes"],
    rows: [
      [`S_${q} (nats)`, sqNats.toFixed(4), `k=${k}`],
      ["Max Entropy S_q,max", sqMax.toFixed(4), "Uniform distribution"],
      ["Normalized S_q / S_max", normalized.toFixed(4), "Range [0, 1]"],
    ],
  }});
}
