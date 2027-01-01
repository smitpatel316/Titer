// Batch 224: Double-stranded DNA concentration from A260 absorbance and dilution factor at 50 ug/mL per absorbance unit, plus A260 from concentration and dilution factor.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeDcaConcentration(input: { absorbance260?: number, dilutionFactor?: number }): Result<{ concentrationUgPerMl: number; tableData: TableData }> {
  const absorbance260 = input?.absorbance260 ?? 0.8, dilutionFactor = input?.dilutionFactor ?? 10;
  if (!(absorbance260 >= 0 && absorbance260 <= 100 && dilutionFactor > 0 && dilutionFactor <= 1000000))
    return { ok: false, error: "Require A260 absorbance in [0, 100] and dilution factor in (0, 1000000]." };
  const concentrationUgPerMl = absorbance260 * 50 * dilutionFactor;
  return finiteOk({ ok: true, concentrationUgPerMl, tableData: { columns: ["DNA Concentration from A260", "Value"], rows: [["DNA concentration (ug/mL)", fmt(concentrationUgPerMl)]] } });
}
export function computeDcaAbsorbance(input: { concentrationUgPerMl?: number, dilutionFactor?: number }): Result<{ absorbance260: number; tableData: TableData }> {
  const concentrationUgPerMl = input?.concentrationUgPerMl ?? 400, dilutionFactor = input?.dilutionFactor ?? 10;
  if (!(concentrationUgPerMl >= 0 && concentrationUgPerMl <= 5000000000 && dilutionFactor > 0 && dilutionFactor <= 1000000))
    return { ok: false, error: "Require DNA concentration in [0, 5000000000] ug/mL and dilution factor in (0, 1000000]." };
  let absorbance260 = concentrationUgPerMl / (50 * dilutionFactor);
  if (absorbance260 > 100 * (1 + 1e-9)) return { ok: false, error: "Implied A260 absorbance exceeds the supported maximum 100." };
  absorbance260 = Math.min(absorbance260, 100);
  return finiteOk({ ok: true, absorbance260, tableData: { columns: ["DNA Concentration from A260", "Value"], rows: [["A260 absorbance", fmt(absorbance260)]] } });
}
