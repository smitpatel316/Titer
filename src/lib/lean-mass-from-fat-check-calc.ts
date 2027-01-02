// Batch 227: Lean mass from body weight and body fat mass, plus body fat mass from body weight and lean mass.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeLmfLean(input: { bodyWeightKg?: number, bodyFatMassKg?: number }): Result<{ leanMassKg: number; tableData: TableData }> {
  const bodyWeightKg = input?.bodyWeightKg ?? 70, bodyFatMassKg = input?.bodyFatMassKg ?? 14;
  if (!(bodyWeightKg >= 0 && bodyWeightKg <= 10000 && bodyFatMassKg >= 0 && bodyFatMassKg <= 10000 && bodyFatMassKg <= bodyWeightKg))
    return { ok: false, error: "Require body weight and body fat mass in [0, 10000] kg, with fat mass no greater than body weight." };
  const leanMassKg = bodyWeightKg - bodyFatMassKg;
  return finiteOk({ ok: true, leanMassKg, tableData: { columns: ["Lean Mass from Fat", "Value"], rows: [["Lean mass (kg)", fmt(leanMassKg)]] } });
}
export function computeLmfFat(input: { bodyWeightKg?: number, leanMassKg?: number }): Result<{ bodyFatMassKg: number; tableData: TableData }> {
  const bodyWeightKg = input?.bodyWeightKg ?? 70, leanMassKg = input?.leanMassKg ?? 56;
  if (!(bodyWeightKg >= 0 && bodyWeightKg <= 10000 && leanMassKg >= 0 && leanMassKg <= 10000 && leanMassKg <= bodyWeightKg))
    return { ok: false, error: "Require body weight and lean mass in [0, 10000] kg, with lean mass no greater than body weight." };
  const bodyFatMassKg = bodyWeightKg - leanMassKg;
  return finiteOk({ ok: true, bodyFatMassKg, tableData: { columns: ["Lean Mass from Fat", "Value"], rows: [["Body fat mass (kg)", fmt(bodyFatMassKg)]] } });
}
