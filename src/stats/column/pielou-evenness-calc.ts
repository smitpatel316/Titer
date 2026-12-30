// Pielou evenness J' = H' / ln(S) (Roadmap S2-367).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePielouText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` };
    counts.push(v);
  }
  if (counts.filter((v) => v > 0).length < 2) return { ok: false, error: "At least 2 taxa must have count > 0." };
  return { ok: true, counts };
}

export function computePielouEvenness(input: { counts: number[] }): Result<{
  shannonH: number; richnessS: number; evennessJ: number; effectiveSpecies: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const pos = counts.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "At least 2 taxa must be > 0 to compute Pielou J'." };
  const mx = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const total = pos.reduce((s, v) => s + v / mx, 0);
  let shannonH = 0;
  for (const v of pos) { const p = v / mx / total; shannonH -= p * Math.log(p); }
  const richnessS = pos.length;
  const evennessJ = Math.min(1, Math.max(0, shannonH / Math.log(richnessS)));
  const effectiveSpecies = Math.exp(shannonH);
  return finiteOk({ ok: true, shannonH, richnessS, evennessJ, effectiveSpecies, tableData: {
    columns: ["Pielou Evenness Metric", "Value", "Notes"],
    rows: [
      ["Pielou J' = H' / ln(S)", evennessJ.toFixed(4), `S=${richnessS} taxa`],
      ["Shannon H' (nats)", shannonH.toFixed(4), "−Σ p ln p"],
      ["Effective Species exp(H')", effectiveSpecies.toFixed(2), "Hill q=1"],
    ],
  }});
}
