// Bulla overlap O and evenness index E (Roadmap S2-389).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBullaText(raw: string): Result<{ abundances: number[] }> {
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

export function computeBullaEvenness(input: { abundances: number[] }): Result<{
  overlapO: number; evennessE: number; sObs: number; tableData: TableData;
}> {
  const arr = input?.abundances;
  if (!Array.isArray(arr) || arr.length < 2 || arr.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite abundances." };
  }
  const pos = arr.filter((v) => v > 0);
  const sObs = pos.length;
  if (sObs < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  const scale = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const scaled = pos.map((v) => v / scale);
  const total = scaled.reduce((s, v) => s + v, 0);
  const invS = 1 / sObs;
  const overlapO = scaled.reduce((s, v) => s + Math.min(v / total, invS), 0);
  const evennessE = Math.max(0, Math.min(1, (overlapO - invS) / (1 - invS)));
  return finiteOk({
    ok: true, overlapO, evennessE, sObs,
    tableData: {
      columns: ["Bulla Evenness Metric", "Value", "Notes"],
      rows: [
        ["Overlap O", overlapO.toFixed(4), "sum min(p_i, 1/S)"],
        ["Evenness E", evennessE.toFixed(4), "(O - 1/S) / (1 - 1/S)"],
        ["Positive taxa S", String(sObs), "Zeroes excluded"],
      ],
    },
  });
}
