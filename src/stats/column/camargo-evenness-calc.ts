// Camargo pairwise evenness index E' (Roadmap S2-380).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCamargoText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` };
    counts.push(v);
  }
  if (counts.filter((v) => v > 0).length < 2) return { ok: false, error: "At least 2 taxa must be > 0." };
  return { ok: true, counts };
}

export function computeCamargoEvenness(input: { counts: number[] }): Result<{
  camargoE: number; richnessS: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const pos = counts.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "At least 2 taxa must be > 0." };
  const scale = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const scaled = pos.map((v) => v / scale);
  const total = scaled.reduce((s, v) => s + v, 0);
  const probs = scaled.map((v) => v / total);
  const richnessS = probs.length;
  let pairDiff = 0;
  for (let i = 0; i < richnessS; i++) {
    for (let j = i + 1; j < richnessS; j++) pairDiff += Math.abs(probs[i] - probs[j]);
  }
  const camargoE = Math.min(1, Math.max(0, 1 - pairDiff / richnessS));
  return finiteOk({ ok: true, camargoE, richnessS, tableData: {
    columns: ["Camargo Evenness Metric", "Value", "Notes"],
    rows: [
      ["Camargo E'", camargoE.toFixed(4), `S=${richnessS} taxa`],
      ["Pairwise Σ|p_i-p_j|/S", (pairDiff / richnessS).toFixed(4), "Zero when uniform"],
    ],
  }});
}
