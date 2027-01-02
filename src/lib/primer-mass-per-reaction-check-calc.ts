// Batch 227: Primer mass per reaction from primer concentration and primer volume, plus primer concentration from primer mass and primer volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePmrMass(input: { primerConcentrationNgPerUl?: number, primerVolumeUl?: number }): Result<{ primerMassNg: number; tableData: TableData }> {
  const primerConcentrationNgPerUl = input?.primerConcentrationNgPerUl ?? 10, primerVolumeUl = input?.primerVolumeUl ?? 2;
  if (!(primerConcentrationNgPerUl >= 0 && primerConcentrationNgPerUl <= 1000000 && primerVolumeUl > 0 && primerVolumeUl <= 1000000 && primerConcentrationNgPerUl * primerVolumeUl <= 1000000000000))
    return { ok: false, error: "Require primer concentration in [0, 1000000] ng/uL, primer volume in (0, 1000000] uL, and an implied primer mass <= 1000000000000 ng." };
  const primerMassNg = primerConcentrationNgPerUl * primerVolumeUl;
  return finiteOk({ ok: true, primerMassNg, tableData: { columns: ["Primer Mass per Reaction", "Value"], rows: [["Primer mass (ng)", fmt(primerMassNg)]] } });
}
export function computePmrConcentration(input: { primerMassNg?: number, primerVolumeUl?: number }): Result<{ primerConcentrationNgPerUl: number; tableData: TableData }> {
  const primerMassNg = input?.primerMassNg ?? 20, primerVolumeUl = input?.primerVolumeUl ?? 2;
  if (!(primerMassNg >= 0 && primerMassNg <= 1000000000000 && primerVolumeUl > 0 && primerVolumeUl <= 1000000 && primerMassNg / primerVolumeUl <= 1000000))
    return { ok: false, error: "Require primer mass in [0, 1000000000000] ng, primer volume in (0, 1000000] uL, and an implied primer concentration <= 1000000 ng/uL." };
  const primerConcentrationNgPerUl = primerMassNg / primerVolumeUl;
  return finiteOk({ ok: true, primerConcentrationNgPerUl, tableData: { columns: ["Primer Mass per Reaction", "Value"], rows: [["Primer concentration (ng/uL)", fmt(primerConcentrationNgPerUl)]] } });
}
