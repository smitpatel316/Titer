// Heip and Buzas-Gibson evenness indices (Roadmap S2-378).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseHeipText(raw: string): Result<{ counts: number[] }> {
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

export function computeHeipEvenness(input: { counts: number[] }): Result<{
  heip: number; buzasGibson: number; shannonH: number; richnessS: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const pos = counts.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "At least 2 taxa must be > 0." };
  const mx = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const total = pos.reduce((s, v) => s + v / mx, 0);
  let shannonH = 0; for (const v of pos) { const p = v / mx / total; shannonH -= p * Math.log(p); }
  const expH = Math.exp(shannonH);
  const richnessS = pos.length;
  const heip = Math.min(1, Math.max(0, (expH - 1) / (richnessS - 1)));
  const buzasGibson = Math.min(1, Math.max(0, expH / richnessS));
  return finiteOk({ ok: true, heip, buzasGibson, shannonH, richnessS, tableData: {
    columns: ["Evenness Metric", "Value", "Notes"],
    rows: [
      ["Heip (exp(H')-1)/(S-1)", heip.toFixed(4), `S=${richnessS}`],
      ["Buzas-Gibson exp(H')/S", buzasGibson.toFixed(4), "Hill q=1 ratio"],
      ["Shannon H' (nats)", shannonH.toFixed(4), "−Σ p ln p"],
    ],
  }});
}
