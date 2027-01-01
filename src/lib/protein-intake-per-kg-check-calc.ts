// Batch 226: Protein intake per kilogram from total protein intake and body weight, plus total protein intake from intake per kilogram and body weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePikPerKg(input: { totalProteinG?: number, bodyWeightKg?: number }): Result<{ proteinGPerKg: number; tableData: TableData }> {
  const totalProteinG = input?.totalProteinG ?? 140, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(totalProteinG >= 0 && totalProteinG <= 100000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && totalProteinG / bodyWeightKg <= 10000))
    return { ok: false, error: "Require total protein intake in [0, 100000] g/day, body weight in (0, 10000] kg, and an implied intake per kg <= 10000 g/kg/day." };
  const proteinGPerKg = totalProteinG / bodyWeightKg;
  return finiteOk({ ok: true, proteinGPerKg, tableData: { columns: ["Protein Intake per kg", "Value"], rows: [["Protein intake (g/kg/day)", fmt(proteinGPerKg)]] } });
}
export function computePikTotal(input: { proteinGPerKg?: number, bodyWeightKg?: number }): Result<{ totalProteinG: number; tableData: TableData }> {
  const proteinGPerKg = input?.proteinGPerKg ?? 2, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(proteinGPerKg >= 0 && proteinGPerKg <= 10000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && proteinGPerKg * bodyWeightKg <= 100000))
    return { ok: false, error: "Require protein intake per kg in [0, 10000] g/kg/day, body weight in (0, 10000] kg, and an implied total protein intake <= 100000 g/day." };
  const totalProteinG = proteinGPerKg * bodyWeightKg;
  return finiteOk({ ok: true, totalProteinG, tableData: { columns: ["Protein Intake per kg", "Value"], rows: [["Total protein intake (g/day)", fmt(totalProteinG)]] } });
}
