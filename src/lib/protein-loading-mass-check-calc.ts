// Batch 222: Protein mass loaded from concentration (mg/mL, numerically ug/uL) and volume, plus volume needed for a target mass.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePlmMass(input: { concentrationMgPerMl?: number, volumeUl?: number }): Result<{ massUg: number; tableData: TableData }> {
  const concentrationMgPerMl = input?.concentrationMgPerMl ?? 2, volumeUl = input?.volumeUl ?? 15;
  if (!(concentrationMgPerMl > 0 && concentrationMgPerMl <= 10000 && volumeUl >= 0 && volumeUl <= 1000000))
    return { ok: false, error: "Require concentrationMgPerMl in (0, 10000] and volumeUl in [0, 1000000]." };
  const massUg = concentrationMgPerMl * volumeUl;
  if (massUg > 1000000000) return { ok: false, error: "Implied protein mass exceeds the supported maximum 1000000000 ug." };
  return finiteOk({ ok: true, massUg, tableData: { columns: ["Protein Loading Mass", "Value"], rows: [["Protein mass (ug)", fmt(massUg)]] } });
}
export function computePlmVolume(input: { massUg?: number, concentrationMgPerMl?: number }): Result<{ volumeUl: number; tableData: TableData }> {
  const massUg = input?.massUg ?? 30, concentrationMgPerMl = input?.concentrationMgPerMl ?? 2;
  if (!(massUg >= 0 && massUg <= 1000000000 && concentrationMgPerMl > 0 && concentrationMgPerMl <= 10000))
    return { ok: false, error: "Require massUg in [0, 1000000000] and concentrationMgPerMl in (0, 10000]." };
  const volumeUl = massUg / concentrationMgPerMl;
  if (volumeUl > 1000000) return { ok: false, error: "Implied volume exceeds the supported maximum 1000000 uL." };
  return finiteOk({ ok: true, volumeUl, tableData: { columns: ["Protein Loading Mass", "Value"], rows: [["Volume (uL)", fmt(volumeUl)]] } });
}
