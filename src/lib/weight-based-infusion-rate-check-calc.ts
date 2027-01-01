// Batch 225: Infusion rate in mg/hour from dose rate in mcg/kg/min and body weight, plus dose rate from mg/hour and body weight.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeWbiRate(input: { doseRateMcgPerKgMin?: number, bodyWeightKg?: number }): Result<{ infusionRateMgPerHour: number; tableData: TableData }> {
  const doseRateMcgPerKgMin = input?.doseRateMcgPerKgMin ?? 5, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(doseRateMcgPerKgMin >= 0 && doseRateMcgPerKgMin <= 10000 && bodyWeightKg > 0 && bodyWeightKg <= 1000))
    return { ok: false, error: "Require dose rate in [0, 10000] mcg/kg/min and body weight in (0, 1000] kg." };
  const infusionRateMgPerHour = doseRateMcgPerKgMin * bodyWeightKg * 60 / 1000;
  return finiteOk({ ok: true, infusionRateMgPerHour, tableData: { columns: ["Weight-Based Infusion Rate", "Value"], rows: [["Infusion rate (mg/hour)", fmt(infusionRateMgPerHour)]] } });
}
export function computeWbiDoseRate(input: { infusionRateMgPerHour?: number, bodyWeightKg?: number }): Result<{ doseRateMcgPerKgMin: number; tableData: TableData }> {
  const infusionRateMgPerHour = input?.infusionRateMgPerHour ?? 21, bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!(infusionRateMgPerHour >= 0 && infusionRateMgPerHour <= 600000 && bodyWeightKg > 0 && bodyWeightKg <= 1000 && infusionRateMgPerHour * 1000 / (bodyWeightKg * 60) <= 10000))
    return { ok: false, error: "Require infusion rate in [0, 600000] mg/hour, body weight in (0, 1000] kg, and an implied dose rate <= 10000 mcg/kg/min." };
  const doseRateMcgPerKgMin = infusionRateMgPerHour * 1000 / (bodyWeightKg * 60);
  return finiteOk({ ok: true, doseRateMcgPerKgMin, tableData: { columns: ["Weight-Based Infusion Rate", "Value"], rows: [["Dose rate (mcg/kg/min)", fmt(doseRateMcgPerKgMin)]] } });
}
