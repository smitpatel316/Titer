// McIntosh diversity and evenness index (Roadmap S2-379).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMcIntoshText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` };
    counts.push(v);
  }
  const pos = counts.filter((v) => v > 0);
  if (pos.length < 2 || pos.reduce((s, v) => s + v, 0) <= 1) return { ok: false, error: "Require >=2 positive taxa and total N > 1." };
  return { ok: true, counts };
}

export function computeMcIntoshDiversity(input: { counts: number[] }): Result<{
  uNorm: number; dominance: number; evenness: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const pos = counts.filter((v) => v > 0);
  const totalN = pos.reduce((s, v) => s + v, 0);
  if (pos.length < 2 || totalN <= 1) return { ok: false, error: "Require >=2 positive taxa and total N > 1." };
  let sumSq = 0; for (const v of pos) sumSq += v * v;
  const uNorm = Math.sqrt(sumSq);
  const dominance = Math.min(1, Math.max(0, (totalN - uNorm) / (totalN - Math.sqrt(totalN))));
  const evenness = Math.min(1, Math.max(0, (totalN - uNorm) / (totalN - totalN / Math.sqrt(pos.length))));
  return finiteOk({ ok: true, uNorm, dominance, evenness, tableData: {
    columns: ["McIntosh Metric", "Value", "Notes"],
    rows: [
      ["McIntosh D_Mc", dominance.toFixed(4), `N=${totalN.toFixed(1)}`],
      ["Evenness E_Mc", evenness.toFixed(4), `S=${pos.length}`],
      ["Euclidean Norm U", uNorm.toFixed(3), "sqrt(Σ n²)"],
    ],
  }});
}
