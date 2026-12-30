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
  uNorm: number | null; dominance: number; evenness: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite weights." };
  }
  const pos = counts.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "Require >=2 positive taxa and total N > 1." };
  // Ratio form so huge weights do not overflow N or sum(n^2):
  // D = (1 - U/N) / (1 - 1/sqrt(N)), E = (1 - U/N) / (1 - 1/sqrt(S)).
  const scale = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const scaled = pos.map((v) => v / scale);
  const scaledTotal = scaled.reduce((s, v) => s + v, 0);
  const totalN = scale * scaledTotal;
  if (!(totalN > 1)) return { ok: false, error: "Require >=2 positive taxa and total N > 1." };
  const uOverN = Math.sqrt(scaled.reduce((s, v) => { const p = v / scaledTotal; return s + p * p; }, 0));
  const uScaled = Math.sqrt(scaled.reduce((s, v) => s + v * v, 0));
  // True U can exceed the finite double range (e.g. two 1e308 weights);
  // report null + the scaled form instead of failing the whole result,
  // since D/E above are ratio-based and remain exact.
  const uRaw = scale * uScaled;
  const uNorm = Number.isFinite(uRaw) ? uRaw : null;
  const dominance = Math.min(1, Math.max(0, (1 - uOverN) / (1 - 1 / Math.sqrt(totalN))));
  const evenness = Math.min(1, Math.max(0, (1 - uOverN) / (1 - 1 / Math.sqrt(pos.length))));
  return finiteOk({ ok: true, uNorm, dominance, evenness, tableData: {
    columns: ["McIntosh Metric", "Value", "Notes"],
    rows: [
      ["McIntosh D_Mc", dominance.toFixed(4), `N=${Number.isFinite(totalN) ? totalN.toFixed(1) : `${scaledTotal.toFixed(3)}×${scale.toExponential(2)}`}`],
      ["Evenness E_Mc", evenness.toFixed(4), `S=${pos.length}`],
      ["Euclidean Norm U", uNorm === null ? `${uScaled.toFixed(3)}×${scale.toExponential(2)}` : uNorm.toFixed(3), uNorm === null ? "sqrt(Σ n²), exceeds finite range" : "sqrt(Σ n²)"],
    ],
  }});
}
