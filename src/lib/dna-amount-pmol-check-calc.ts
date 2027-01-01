// Batch 221: DNA amount in pmol from mass and length (650 g/mol per bp), plus mass from pmol and length.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDapPmol(input: { massNg?: number, lengthBp?: number }): Result<{ amountPmol: number; tableData: TableData }> {
  const massNg = input?.massNg ?? 100, lengthBp = input?.lengthBp ?? 1000;
  if (!Number.isFinite(massNg) || massNg <= 0 || massNg > 1000000000 || !Number.isFinite(lengthBp) || lengthBp <= 0 || lengthBp > 1000000000)
    return { ok: false, error: "Require massNg in (0, 1000000000], lengthBp in (0, 1000000000]." };
  const amountPmol = massNg * 1000 / (lengthBp * 650);
  return finiteOk({ ok: true, amountPmol, tableData: { columns: ["Amount (pmol)", "Value"], rows: [["Amount (pmol)", String(Number(amountPmol.toPrecision(6)))]] } });
}
export function computeDapNg(input: { amountPmol?: number, lengthBp?: number }): Result<{ massNg: number; tableData: TableData }> {
  const amountPmol = input?.amountPmol ?? 0.15, lengthBp = input?.lengthBp ?? 1000;
  if (!Number.isFinite(amountPmol) || amountPmol <= 0 || amountPmol > 1000000000 || !Number.isFinite(lengthBp) || lengthBp <= 0 || lengthBp > 1000000000)
    return { ok: false, error: "Require amountPmol in (0, 1000000000], lengthBp in (0, 1000000000]." };
  const massNg = amountPmol * lengthBp * 650 / 1000;
  return finiteOk({ ok: true, massNg, tableData: { columns: ["DNA mass (ng)", "Value"], rows: [["DNA mass (ng)", String(Number(massNg.toPrecision(6)))]] } });
}
