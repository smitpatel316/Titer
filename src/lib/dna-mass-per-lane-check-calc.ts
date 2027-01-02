// Batch 226: DNA mass per gel lane from DNA concentration and loading volume, plus DNA concentration from lane mass and loading volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeDmlMass(input: { dnaConcentrationNgPerUl?: number, loadingVolumeUl?: number }): Result<{ dnaMassNg: number; tableData: TableData }> {
  const dnaConcentrationNgPerUl = input?.dnaConcentrationNgPerUl ?? 50, loadingVolumeUl = input?.loadingVolumeUl ?? 10;
  if (!(dnaConcentrationNgPerUl >= 0 && dnaConcentrationNgPerUl <= 1000000 && typeof loadingVolumeUl === "number" && loadingVolumeUl >= 0 && loadingVolumeUl <= 1000000 && dnaConcentrationNgPerUl * loadingVolumeUl <= 1000000000))
    return { ok: false, error: "Require DNA concentration in [0, 1000000] ng/uL, loading volume in [0, 1000000] uL, and an implied lane mass <= 1000000000 ng." };
  const dnaMassNg = dnaConcentrationNgPerUl * loadingVolumeUl;
  return finiteOk({ ok: true, dnaMassNg, tableData: { columns: ["DNA Mass per Lane", "Value"], rows: [["DNA mass per lane (ng)", fmt(dnaMassNg)]] } });
}
export function computeDmlConcentration(input: { dnaMassNg?: number, loadingVolumeUl?: number }): Result<{ dnaConcentrationNgPerUl: number; tableData: TableData }> {
  const dnaMassNg = input?.dnaMassNg ?? 500, loadingVolumeUl = input?.loadingVolumeUl ?? 10;
  if (!(dnaMassNg >= 0 && dnaMassNg <= 1000000000 && loadingVolumeUl > 0 && loadingVolumeUl <= 1000000 && dnaMassNg / loadingVolumeUl <= 1000000))
    return { ok: false, error: "Require DNA mass per lane in [0, 1000000000] ng, loading volume in (0, 1000000] uL, and an implied concentration <= 1000000 ng/uL." };
  const dnaConcentrationNgPerUl = dnaMassNg / loadingVolumeUl;
  return finiteOk({ ok: true, dnaConcentrationNgPerUl, tableData: { columns: ["DNA Mass per Lane", "Value"], rows: [["DNA concentration (ng/uL)", fmt(dnaConcentrationNgPerUl)]] } });
}
