// Gini-Simpson and inverse Simpson diversity index (Roadmap S2-371).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseGiniSimpsonText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite weights." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid weight "${t}".` };
    counts.push(v);
  }
  if (counts.reduce((s, v) => s + v, 0) <= 0) return { ok: false, error: "Total weight must be > 0." };
  return { ok: true, counts };
}

export function computeGiniSimpson(input: { counts: number[] }): Result<{
  simpsonD: number; giniSimpson: number; inverseSimpson: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const mx = counts.reduce((m, v) => Math.max(m, v), -Infinity);
  if (mx <= 0) return { ok: false, error: "Total weight must be > 0." };
  const total = counts.reduce((s, v) => s + v / mx, 0);
  let simpsonD = 0;
  for (const v of counts) { const p = v / mx / total; simpsonD += p * p; }
  const giniSimpson = Math.max(0, 1 - simpsonD);
  const inverseSimpson = 1 / simpsonD;
  return finiteOk({ ok: true, simpsonD, giniSimpson, inverseSimpson, tableData: {
    columns: ["Gini-Simpson Metric", "Value", "Notes"],
    rows: [
      ["Gini-Simpson (1 - D)", giniSimpson.toFixed(4), `Bins=${counts.length}`],
      ["Simpson Dominance (D)", simpsonD.toFixed(4), "Σ p²"],
      ["Inverse Simpson (1 / D)", inverseSimpson.toFixed(3), "Hill q=2"],
    ],
  }});
}
