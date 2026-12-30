// Sheldon evenness E = exp(H')/S with Hill N1, N2 (Roadmap S2-391).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSheldonText(raw: string): Result<{ abundances: number[] }> {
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

export function computeSheldonEvenness(input: { abundances: number[] }): Result<{
  sheldonE: number; shannonH: number; hillN1: number; hillN2: number; sObs: number; tableData: TableData;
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
  let shannonH = 0; let simpsonD = 0;
  for (const v of scaled) { const p = v / total; shannonH -= p * Math.log(p); simpsonD += p * p; }
  const hillN1 = Math.exp(shannonH);
  const hillN2 = 1 / simpsonD;
  const sheldonE = hillN1 / sObs;
  return finiteOk({
    ok: true, sheldonE, shannonH, hillN1, hillN2, sObs,
    tableData: {
      columns: ["Sheldon Evenness Metric", "Value", "Notes"],
      rows: [
        ["Sheldon E", sheldonE.toFixed(4), "exp(H') / S"],
        ["Hill N1", hillN1.toFixed(3), `H'=${shannonH.toFixed(4)}`],
        ["Hill N2", hillN2.toFixed(3), `S=${sObs}`],
      ],
    },
  });
}
