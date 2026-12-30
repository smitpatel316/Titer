// Simpson evenness E_{1/D} = (1 / D) / S (Roadmap S2-375).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSimpsonEvennessText(raw: string): Result<{ counts: number[] }> {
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

export function computeSimpsonEvenness(input: { counts: number[] }): Result<{
  simpsonD: number; inverseSimpson: number; evenness: number; richnessS: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const pos = counts.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "At least 2 taxa must be > 0." };
  const mx = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const total = pos.reduce((s, v) => s + v / mx, 0);
  let simpsonD = 0;
  for (const v of pos) { const p = v / mx / total; simpsonD += p * p; }
  const inverseSimpson = 1 / simpsonD;
  const richnessS = pos.length;
  const evenness = Math.min(1, Math.max(0, inverseSimpson / richnessS));
  return finiteOk({ ok: true, simpsonD, inverseSimpson, evenness, richnessS, tableData: {
    columns: ["Simpson Evenness Metric", "Value", "Notes"],
    rows: [
      ["Evenness E_{1/D}", evenness.toFixed(4), `S=${richnessS}`],
      ["Inverse Simpson (1 / D)", inverseSimpson.toFixed(3), "Effective species"],
      ["Dominance D", simpsonD.toFixed(4), "Σ p²"],
    ],
  }});
}
