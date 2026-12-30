// Smith-Wilson evenness index E_var (Roadmap S2-385).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSmithWilsonText(raw: string): Result<{ abundances: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 positive finite abundances." };
  const abundances: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `Invalid non-negative value "${t}".` };
    abundances.push(v);
  }
  if (abundances.filter((x) => x > 0).length < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  return { ok: true, abundances };
}

export function computeSmithWilsonEvenness(input: { abundances: number[] }): Result<{
  eVar: number; varLog: number; sObs: number; tableData: TableData;
}> {
  const arr = input?.abundances;
  if (!Array.isArray(arr) || arr.length < 2 || arr.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite abundances." };
  }
  const pos = arr.filter((v) => v > 0);
  if (pos.length < 2) return { ok: false, error: "Require at least 2 strictly positive taxa." };
  const logs = pos.map(Math.log);
  const mean = logs.reduce((s, v) => s + v, 0) / logs.length;
  const varLog = logs.reduce((s, v) => s + (v - mean) * (v - mean), 0) / logs.length;
  const eVar = 1 - (2 / Math.PI) * Math.atan(varLog);
  return finiteOk({
    ok: true, eVar, varLog, sObs: pos.length,
    tableData: {
      columns: ["Smith-Wilson Evenness", "Value", "Notes"],
      rows: [
        ["E_var", eVar.toFixed(4), "1 - (2/pi)*atan(Var(ln n))"],
        ["Var(ln n)", varLog.toFixed(4), "Population variance of ln(n_i)"],
        ["Positive taxa S", String(pos.length), "Zeroes excluded"],
      ],
    },
  });
}
