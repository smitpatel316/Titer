// Kvalseth (1991) odds-measure evenness E_k = (N2 - 1)/(S - 1) (Roadmap S2-397).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKvalsethText(raw: string): Result<{ abundances: number[] }> {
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

export function computeKvalsethEvenness(input: { abundances: number[] }): Result<{
  eK: number; hillN2: number; sObs: number; tableData: TableData;
}> {
  const arr = input?.abundances;
  if (!Array.isArray(arr) || arr.length < 2 || arr.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite abundances." };
  }
  const pos = arr.filter((v) => v > 0);
  const sObs = pos.length;
  if (sObs < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  const scale = pos.reduce((m, v) => Math.max(m, v), 0);
  const scaled = pos.map((v) => v / scale);
  const total = scaled.reduce((s, v) => s + v, 0);
  const simpsonD = scaled.reduce((s, v) => { const p = v / total; return s + p * p; }, 0);
  const hillN2 = 1 / simpsonD;
  const eK = (hillN2 - 1) / (sObs - 1);
  return finiteOk({
    ok: true, eK, hillN2, sObs,
    tableData: {
      columns: ["Kvalseth Evenness Metric", "Value", "Notes"],
      rows: [
        ["Odds Evenness E_k", eK.toFixed(4), "(N2 - 1) / (S - 1)"],
        ["Hill N2", hillN2.toFixed(4), "1 / sum(p_i^2)"],
        ["Positive taxa S", String(sObs), "Zeroes excluded"],
      ],
    },
  });
}
