// ICH Q1B photostability confirmatory exposure: 1.2 million lux-hours
// visible and 200 Wh/m^2 near-UV (Roadmap D4-188).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const nonNeg = (v: number) => Number.isFinite(v) && v >= 0;
export interface VisibleResult { pctOfTarget: number; meets: boolean; tableData: TableData }
export function computeVisibleExposure(input: { luxHours: number }): Result<VisibleResult> {
  const v = input?.luxHours;
  if (!nonNeg(v)) return { ok: false, error: "Exposure must be non-negative (lux-hours)." };
  const pctOfTarget = v / 1_200_000 * 100;
  if (!Number.isFinite(pctOfTarget)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, pctOfTarget, meets: v >= 1_200_000, tableData: {
    columns: ["ICH Q1B visible exposure", "Value"],
    rows: [["% of 1.2M lux-hour target", pctOfTarget.toPrecision(4)],
      ["Meets confirmatory exposure", v >= 1_200_000 ? "yes" : "no"] ] } };
}
export interface UvResult { pctOfTarget: number; meets: boolean; tableData: TableData }
export function computeUvExposure(input: { wattHoursPerM2: number }): Result<UvResult> {
  const v = input?.wattHoursPerM2;
  if (!nonNeg(v)) return { ok: false, error: "UV exposure must be non-negative (Wh/m2)." };
  const pctOfTarget = v / 200 * 100;
  if (!Number.isFinite(pctOfTarget)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, pctOfTarget, meets: v >= 200, tableData: {
    columns: ["ICH Q1B near-UV exposure", "Value"],
    rows: [["% of 200 Wh/m2 target", pctOfTarget.toPrecision(4)],
      ["Meets confirmatory exposure", v >= 200 ? "yes" : "no"] ] } };
}
export interface TimeResult { hours: number; tableData: TableData }
export function computeExposureTime(input: { illuminanceLux: number }): Result<TimeResult> {
  const lux = input?.illuminanceLux;
  if (!(Number.isFinite(lux) && lux > 0)) return { ok: false, error: "Illuminance must be positive (lux)." };
  const hours = 1_200_000 / lux;
  if (!Number.isFinite(hours)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, hours, tableData: {
    columns: ["Time to Q1B visible exposure", "Value"],
    rows: [["Hours to 1.2M lux-hours", hours.toPrecision(5)],
      ["Assumptions", "Constant illuminance; UV target must also be met"] ] } };
}
