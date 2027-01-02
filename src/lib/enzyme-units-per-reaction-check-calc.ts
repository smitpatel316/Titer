// Batch 226: Enzyme units per reaction from activity concentration and enzyme volume, plus activity concentration from units per reaction and enzyme volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeEurUnits(input: { enzymeActivityUnitsPerUl?: number, enzymeVolumeUl?: number }): Result<{ enzymeUnits: number; tableData: TableData }> {
  const enzymeActivityUnitsPerUl = input?.enzymeActivityUnitsPerUl ?? 5, enzymeVolumeUl = input?.enzymeVolumeUl ?? 2;
  if (!(enzymeActivityUnitsPerUl >= 0 && enzymeActivityUnitsPerUl <= 1000000 && typeof enzymeVolumeUl === "number" && enzymeVolumeUl >= 0 && enzymeVolumeUl <= 1000000 && enzymeActivityUnitsPerUl * enzymeVolumeUl <= 1000000000))
    return { ok: false, error: "Require enzyme activity in [0, 1000000] units/uL, enzyme volume in [0, 1000000] uL, and implied units per reaction <= 1000000000." };
  const enzymeUnits = enzymeActivityUnitsPerUl * enzymeVolumeUl;
  return finiteOk({ ok: true, enzymeUnits, tableData: { columns: ["Enzyme Units per Reaction", "Value"], rows: [["Enzyme units per reaction", fmt(enzymeUnits)]] } });
}
export function computeEurActivity(input: { enzymeUnits?: number, enzymeVolumeUl?: number }): Result<{ enzymeActivityUnitsPerUl: number; tableData: TableData }> {
  const enzymeUnits = input?.enzymeUnits ?? 10, enzymeVolumeUl = input?.enzymeVolumeUl ?? 2;
  if (!(enzymeUnits >= 0 && enzymeUnits <= 1000000000 && enzymeVolumeUl > 0 && enzymeVolumeUl <= 1000000 && enzymeUnits / enzymeVolumeUl <= 1000000))
    return { ok: false, error: "Require enzyme units per reaction in [0, 1000000000], enzyme volume in (0, 1000000] uL, and an implied activity <= 1000000 units/uL." };
  const enzymeActivityUnitsPerUl = enzymeUnits / enzymeVolumeUl;
  return finiteOk({ ok: true, enzymeActivityUnitsPerUl, tableData: { columns: ["Enzyme Units per Reaction", "Value"], rows: [["Enzyme activity (units/uL)", fmt(enzymeActivityUnitsPerUl)]] } });
}
