// HPLC suitability: resolution, theoretical plates, USP tailing
// factor (Roadmap D4-182).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const pos = (v: number) => Number.isFinite(v) && v > 0;
export interface ResolutionResult { resolution: number; baseline: boolean; tableData: TableData }
export function computeHplcResolution(input: { retentionDiffMin: number; width1Min?: number; width2Min?: number }): Result<ResolutionResult> {
  const dt = input?.retentionDiffMin, w1 = input?.width1Min ?? 0.2, w2 = input?.width2Min ?? 0.24;
  if (!(Number.isFinite(dt) && dt >= 0) || ![w1, w2].every(pos)) return { ok: false, error: "Retention difference must be non-negative and peak widths positive." };
  const resolution = Number.isFinite(w1 + w2) && Number.isFinite(2 * dt)
    ? 2 * dt / (w1 + w2) : dt / (w1 / 2 + w2 / 2);
  if (!Number.isFinite(resolution)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, resolution, baseline: resolution >= 1.5, tableData: {
    columns: ["HPLC resolution", "Value"],
    rows: [["Resolution Rs", resolution.toPrecision(4)],
      ["Baseline separated (Rs >= 1.5)", resolution >= 1.5 ? "yes" : "no"],
      ["Assumptions", `Widths at base ${w1} and ${w2} min`]] } };
}
export interface PlatesResult { plates: number; hetpMm: number | null; tableData: TableData }
export function computeHplcPlates(input: { retentionMin: number; widthMin?: number; columnLengthMm?: number }): Result<PlatesResult> {
  const tr = input?.retentionMin, w = input?.widthMin ?? 0.2, len = input?.columnLengthMm ?? 150;
  if (![tr, w, len].every(pos)) return { ok: false, error: "Retention time, width and column length must be positive." };
  const plates = 16 * (tr / w) ** 2;
  const hetpMm = len / plates;
  if (!Number.isFinite(plates) || !(hetpMm > 0) || !Number.isFinite(hetpMm)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, plates, hetpMm, tableData: {
    columns: ["HPLC theoretical plates", "Value"],
    rows: [["Plates N", plates.toPrecision(5)], ["HETP (mm)", hetpMm.toPrecision(4)],
      ["Assumptions", `Base width ${w} min; column ${len} mm; N = 16 (tR/w)^2`]] } };
}
export interface TailingResult { tailing: number; tableData: TableData }
export function computeUspTailing(input: { backWidth: number; frontWidth?: number }): Result<TailingResult> {
  const b = input?.backWidth, a = input?.frontWidth ?? 0.1;
  if (![a, b].every(pos)) return { ok: false, error: "Front and back half-widths at 5% height must be positive." };
  const tailing = Number.isFinite(a + b) && Number.isFinite(2 * a)
    ? (a + b) / (2 * a) : 0.5 + (b / 2) / a;
  if (!Number.isFinite(tailing)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, tailing, tableData: {
    columns: ["USP tailing factor", "Value"],
    rows: [["Tailing factor", tailing.toPrecision(4)],
      ["Within typical limit (<= 2.0)", tailing <= 2 ? "yes" : "no"],
      ["Assumptions", `Front half-width ${a} at 5% peak height; T = (a+b)/(2a)`]] } };
}
