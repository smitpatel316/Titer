// Batch 226: Body fat mass from body fat percent and body weight, plus body fat percent from fat mass and body weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent strictly below 100 must not display as exactly
// the cap at 6 sig figs; keep enough digits (sweep205).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computeBfmMass(input: { bodyFatPercent?: number, bodyWeightKg?: number }): Result<{ bodyFatMassKg: number; tableData: TableData }> {
  const bodyFatPercent = input?.bodyFatPercent ?? 20, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(bodyFatPercent >= 0 && bodyFatPercent <= 100 && bodyWeightKg > 0 && bodyWeightKg <= 10000))
    return { ok: false, error: "Require body fat percent in [0, 100] and body weight in (0, 10000] kg." };
  const bodyFatMassKg = bodyFatPercent * bodyWeightKg / 100;
  return finiteOk({ ok: true, bodyFatMassKg, tableData: { columns: ["Body Fat Mass", "Value"], rows: [["Body fat mass (kg)", fmt(bodyFatMassKg)]] } });
}
export function computeBfmPercent(input: { bodyFatMassKg?: number, bodyWeightKg?: number }): Result<{ bodyFatPercent: number; tableData: TableData }> {
  const bodyFatMassKg = input?.bodyFatMassKg ?? 14, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(bodyFatMassKg >= 0 && bodyFatMassKg <= 10000 && bodyWeightKg > 0 && bodyWeightKg <= 10000 && bodyFatMassKg <= bodyWeightKg))
    return { ok: false, error: "Require body fat mass in [0, 10000] kg, body weight in (0, 10000] kg, and fat mass no greater than body weight." };
  const bodyFatPercent = 100 * bodyFatMassKg / bodyWeightKg;
  return finiteOk({ ok: true, bodyFatPercent, tableData: { columns: ["Body Fat Mass", "Value"], rows: [["Body fat (%)", fmtBounded(bodyFatPercent)]] } });
}
