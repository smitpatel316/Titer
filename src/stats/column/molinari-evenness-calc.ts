// Molinari (1989) calibrated evenness G_{2,1} from Alatalo F_{2,1} (Roadmap S2-395).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMolinariText(raw: string): Result<{ abundances: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative finite abundances." };
  const abundances: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid non-negative value "${t}".` };
    abundances.push(v);
  }
  if (abundances.filter((x) => x > 0).length < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  return { ok: true, abundances };
}

export function computeMolinariEvenness(input: { abundances: number[] }): Result<{
  g21: number; f21: number; hillN1: number; hillN2: number; tableData: TableData;
}> {
  const arr = input?.abundances;
  if (!Array.isArray(arr) || arr.length < 2 || arr.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite abundances." };
  }
  const pos = arr.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  const scale = pos.reduce((m, v) => Math.max(m, v), 0);
  const scaled = pos.map((v) => v / scale);
  const total = scaled.reduce((s, v) => s + v, 0);
  let h = 0; let d = 0;
  for (const v of scaled) { const p = v / total; h -= p * Math.log(p); d += p * p; }
  const hillN1 = Math.exp(h);
  const hillN2 = 1 / d;
  if (!Number.isFinite(hillN1) || hillN1 <= 1) return { ok: false, error: "Hill N1 must exceed 1." };
  const f21 = Math.max(0, Math.min(1, (hillN2 - 1) / (hillN1 - 1)));
  const g21 = f21 > Math.SQRT1_2 ? (2 / Math.PI) * Math.asin(f21) * f21 : f21 * f21 * f21;
  return finiteOk({
    ok: true, g21, f21, hillN1, hillN2,
    tableData: {
      columns: ["Molinari Evenness Metric", "Value", "Notes"],
      rows: [
        ["G_{2,1}", g21.toFixed(4), "Molinari (1989) calibrated"],
        ["Alatalo F_{2,1}", f21.toFixed(4), "(N2 - 1) / (N1 - 1)"],
        ["Hill N1 / N2", `${hillN1.toFixed(2)} / ${hillN2.toFixed(2)}`, `S=${pos.length}`],
      ],
    },
  });
}
