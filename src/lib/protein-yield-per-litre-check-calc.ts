// Batch 225: Protein yield per litre from total protein and culture volume, plus total protein from yield per litre and culture volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePylPerLitre(input: { totalProteinMg?: number, cultureVolumeL?: number }): Result<{ yieldMgPerL: number; tableData: TableData }> {
  const totalProteinMg = input?.totalProteinMg ?? 250, cultureVolumeL = input?.cultureVolumeL ?? 0.5;
  if (!(totalProteinMg >= 0 && totalProteinMg <= 1000000000 && cultureVolumeL > 0 && cultureVolumeL <= 1000000 && totalProteinMg / cultureVolumeL <= 1000000000))
    return { ok: false, error: "Require total protein in [0, 1000000000] mg, culture volume in (0, 1000000] L, and an implied yield <= 1000000000 mg/L." };
  const yieldMgPerL = totalProteinMg / cultureVolumeL;
  return finiteOk({ ok: true, yieldMgPerL, tableData: { columns: ["Protein Yield per Litre", "Value"], rows: [["Protein yield (mg/L)", fmt(yieldMgPerL)]] } });
}
export function computePylTotal(input: { yieldMgPerL?: number, cultureVolumeL?: number }): Result<{ totalProteinMg: number; tableData: TableData }> {
  const yieldMgPerL = input?.yieldMgPerL ?? 500, cultureVolumeL = input?.cultureVolumeL ?? 0.5;
  if (!(yieldMgPerL >= 0 && yieldMgPerL <= 1000000000 && cultureVolumeL > 0 && cultureVolumeL <= 1000000 && yieldMgPerL * cultureVolumeL <= 1000000000))
    return { ok: false, error: "Require protein yield in [0, 1000000000] mg/L, culture volume in (0, 1000000] L, and an implied total protein <= 1000000000 mg." };
  const totalProteinMg = yieldMgPerL * cultureVolumeL;
  return finiteOk({ ok: true, totalProteinMg, tableData: { columns: ["Protein Yield per Litre", "Value"], rows: [["Total protein (mg)", fmt(totalProteinMg)]] } });
}
