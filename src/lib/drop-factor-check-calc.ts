// Batch 219: Drops per minute from volume, duration and drop factor, plus mL/h back-calculated from drops/min.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const dfOk = (x: number) => Number.isFinite(x) && x > 0 && x <= 1000;
export function computeDrpDrops(input: { volumeMl?: number; hours?: number; dropFactor?: number }): Result<{ dropsPerMin: number; tableData: TableData }> {
  const volumeMl = input?.volumeMl ?? 500, hours = input?.hours ?? 4, dropFactor = input?.dropFactor ?? 20;
  if (!Number.isFinite(volumeMl) || volumeMl < 0 || volumeMl > 1e6 || !Number.isFinite(hours) || hours <= 0 || hours > 1e4 || !dfOk(dropFactor))
    return { ok: false, error: "Require volumeMl in [0, 1e6], hours in (0, 1e4], dropFactor in (0, 1000]." };
  const dropsPerMin = (volumeMl * dropFactor) / (hours * 60);
  return finiteOk({ ok: true, dropsPerMin, tableData: { columns: ["IV Drop Factor", "Value"], rows: [["Drip rate (gtt/min)", String(Number(dropsPerMin.toPrecision(6)))], ["Drip rate rounded (whole drops/min)", String(Math.round(dropsPerMin))], ["Rate (mL/h)", String(Number((volumeMl / hours).toPrecision(6)))]] } });
}
export function computeDrpRate(input: { dropsPerMin?: number; dropFactor?: number }): Result<{ mlPerHour: number; tableData: TableData }> {
  const dropsPerMin = input?.dropsPerMin ?? 40, dropFactor = input?.dropFactor ?? 20;
  if (!Number.isFinite(dropsPerMin) || dropsPerMin < 0 || dropsPerMin > 1e6 || !dfOk(dropFactor))
    return { ok: false, error: "Require dropsPerMin in [0, 1e6], dropFactor in (0, 1000]." };
  const mlPerHour = (dropsPerMin * 60) / dropFactor;
  return finiteOk({ ok: true, mlPerHour, tableData: { columns: ["Infusion Rate", "Value"], rows: [["Rate (mL/h)", String(Number(mlPerHour.toPrecision(6)))]] } });
}
