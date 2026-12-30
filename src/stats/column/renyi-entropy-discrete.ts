// Rényi discrete entropy, collision/min-entropy & Hill diversity (Roadmap S2-355).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseRenyiText(raw: string): Result<{ weights: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const weights: number[] = [];
  for (const t of toks) { const v = Number(t); if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` }; weights.push(v); }
  return { ok: true, weights };
}
export function computeRenyiEntropyDiscrete(input: { weights: number[]; alpha?: number }): Result<{
  hAlphaBits: number; h2Bits: number; hInfBits: number; hillDiversity: number; tableData: TableData;
}> {
  const weights = input?.weights; const alpha = input?.alpha ?? 2;
  if (!Array.isArray(weights) || weights.length < 2 || weights.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0) return { ok: false, error: "Order alpha must be finite and > 0." };
  const mw = weights.reduce((m, v) => Math.max(m, v), 0);
  if (mw <= 0) return { ok: false, error: "Total weight must be > 0." };
  const total = weights.reduce((s, v) => s + v / mw, 0);
  const probs = weights.map((v) => v / mw / total).filter((p) => p > 0);
  let hAlphaBits = 0;
  if (Math.abs(alpha - 1) < 1e-6) {
    for (const p of probs) hAlphaBits -= p * Math.log2(p);
  } else {
    let s = 0; for (const p of probs) s += Math.pow(p, alpha);
    hAlphaBits = Math.log2(s) / (1 - alpha);
  }
  let s2 = 0, maxP = 0; for (const p of probs) { s2 += p * p; if (p > maxP) maxP = p; }
  const h2Bits = -Math.log2(s2);
  const hInfBits = -Math.log2(maxP);
  const hillDiversity = Math.pow(2, hAlphaBits);
  const tableData: TableData = {
    columns: ["Rényi Entropy Metric", "Value", "Notes"],
    rows: [
      [`H_${alpha} (bits)`, hAlphaBits.toFixed(4), `Hill=${hillDiversity.toFixed(3)}`],
      ["Collision H₂ (bits)", h2Bits.toFixed(4), "Order α=2"],
      ["Min-entropy H∞ (bits)", hInfBits.toFixed(4), "Worst-case predictability"],
    ],
  };
  return finiteOk({ ok: true, hAlphaBits, h2Bits, hInfBits, hillDiversity, tableData });
}
