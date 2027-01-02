// Batch 226: Antibody mass per sample from antibody concentration and sample volume, plus sample volume from antibody mass and concentration.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
// Exact integer results must not round at 6 sig figs (sweep208:
// 1234567 -> "1234570"); non-integers keep 6 sig figs.
const fmt = (x: number): string => Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6)));

export function computeAmsMass(input: { antibodyConcentrationUgPerMl?: number, sampleVolumeMl?: number }): Result<{ antibodyMassUg: number; tableData: TableData }> {
  const antibodyConcentrationUgPerMl = input?.antibodyConcentrationUgPerMl ?? 20, sampleVolumeMl = input?.sampleVolumeMl ?? 0.5;
  if (!(typeof antibodyConcentrationUgPerMl === "number" && antibodyConcentrationUgPerMl >= 0 && antibodyConcentrationUgPerMl <= 1000000 && sampleVolumeMl >= 0 && sampleVolumeMl <= 1000000 && antibodyConcentrationUgPerMl * sampleVolumeMl <= 1000000000))
    return { ok: false, error: "Require antibody concentration in [0, 1000000] ug/mL, sample volume in [0, 1000000] mL, and an implied antibody mass <= 1000000000 ug." };
  const antibodyMassUg = antibodyConcentrationUgPerMl * sampleVolumeMl;
  return finiteOk({ ok: true, antibodyMassUg, tableData: { columns: ["Antibody Mass per Sample", "Value"], rows: [["Antibody mass per sample (ug)", fmt(antibodyMassUg)]] } });
}
export function computeAmsVolume(input: { antibodyMassUg?: number, antibodyConcentrationUgPerMl?: number }): Result<{ sampleVolumeMl: number; tableData: TableData }> {
  const antibodyMassUg = input?.antibodyMassUg ?? 10, antibodyConcentrationUgPerMl = input?.antibodyConcentrationUgPerMl ?? 20;
  if (!(antibodyMassUg >= 0 && antibodyMassUg <= 1000000000 && antibodyConcentrationUgPerMl > 0 && antibodyConcentrationUgPerMl <= 1000000 && antibodyMassUg / antibodyConcentrationUgPerMl <= 1000000))
    return { ok: false, error: "Require antibody mass in [0, 1000000000] ug, antibody concentration in (0, 1000000] ug/mL, and an implied sample volume <= 1000000 mL." };
  const sampleVolumeMl = antibodyMassUg / antibodyConcentrationUgPerMl;
  return finiteOk({ ok: true, sampleVolumeMl, tableData: { columns: ["Antibody Mass per Sample", "Value"], rows: [["Sample volume (mL)", fmt(sampleVolumeMl)]] } });
}
