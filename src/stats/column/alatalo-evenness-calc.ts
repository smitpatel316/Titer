// Alatalo modified Hill's ratio F_{2,1} = (N2 - 1)/(N1 - 1) (Roadmap S2-393).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseAlataloText(raw: string): Result<{ abundances: number[] }> {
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

export function computeAlataloEvenness(input: { abundances: number[] }): Result<{
  f21: number; hillN1: number; hillN2: number; sObs: number; tableData: TableData;
}> {
  const arr = input?.abundances;
  if (!Array.isArray(arr) || arr.length < 2 || arr.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite abundances." };
  }
  const pos = arr.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  const scale = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const scaled = pos.map((v) => v / scale);
  const total = scaled.reduce((s, v) => s + v, 0);
  let h = 0; let d = 0;
  for (const v of scaled) { const p = v / total; h -= p * Math.log(p); d += p * p; }
  const hillN1 = Math.exp(h);
  const hillN2 = 1 / d;
  if (!Number.isFinite(hillN1) || hillN1 <= 1) return { ok: false, error: "Hill N1 must exceed 1 for Alatalo F_{2,1}." };
  const f21 = (hillN2 - 1) / (hillN1 - 1);
  return finiteOk({
    ok: true, f21, hillN1, hillN2, sObs: pos.length,
    tableData: {
      columns: ["Alatalo Evenness Metric", "Value", "Notes"],
      rows: [
        ["Alatalo F_{2,1}", f21.toFixed(4), "(N2 - 1) / (N1 - 1)"],
        ["Hill N1", hillN1.toFixed(3), "exp(H')"],
        ["Hill N2", hillN2.toFixed(3), "1 / sum(p_i^2)"],
      ],
    },
  });
}
