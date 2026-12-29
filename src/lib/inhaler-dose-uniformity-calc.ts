// Inhaler delivered dose, fine-particle fraction, dose uniformity
// window (Roadmap D4-184).
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim(); if (!s) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const pos = (v: number) => Number.isFinite(v) && v > 0;
export interface DeliveredResult { pctLabel: number; tableData: TableData }
export function computeDeliveredDose(input: { deliveredMcg: number; labelMcg?: number }): Result<DeliveredResult> {
  const d = input?.deliveredMcg, label = input?.labelMcg ?? 100;
  if (!(Number.isFinite(d) && d >= 0) || !pos(label)) return { ok: false, error: "Delivered dose must be non-negative and label dose positive." };
  const pctLabel = d / label * 100;
  if (!Number.isFinite(pctLabel)) return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, pctLabel, tableData: {
    columns: ["Inhaler delivered dose", "Value"],
    rows: [["Delivered (% label)", pctLabel.toPrecision(4)],
      ["Assumptions", `Label claim ${label} mcg per actuation`]] } };
}
export interface FpfResult { fpfPct: number; tableData: TableData }
export function computeFineParticleFraction(input: { fineMcg: number; deliveredMcg?: number }): Result<FpfResult> {
  const fine = input?.fineMcg, delivered = input?.deliveredMcg ?? 90;
  if (!pos(delivered) || !(Number.isFinite(fine) && fine >= 0))
    return { ok: false, error: "Fine-particle dose must be non-negative and delivered dose positive." };
  if (fine > delivered) return { ok: false, error: "Fine-particle dose cannot exceed delivered dose." };
  const fpfPct = fine / delivered * 100;
  return { ok: true, fpfPct, tableData: {
    columns: ["Fine-particle fraction", "Value"],
    rows: [["FPF (% delivered)", fpfPct.toPrecision(4)],
      ["Assumptions", `Delivered dose ${delivered} mcg; fine fraction as defined by the impactor method`]] } };
}
export interface UniformityResult { dosePctLabel: number; withinWindow: boolean; tableData: TableData }
export function computeDoseUniformity(input: { dosePctLabel: number }): Result<UniformityResult> {
  const v = input?.dosePctLabel;
  if (!(Number.isFinite(v) && v >= 0)) return { ok: false, error: "Dose (% label) must be non-negative." };
  const withinWindow = v >= 75 && v <= 125;
  return { ok: true, dosePctLabel: v, withinWindow, tableData: {
    columns: ["Inhaler dose uniformity", "Value"],
    rows: [["Within 75-125% label", withinWindow ? "yes" : "no"],
      ["Assumptions", "Single-dose window check only; compendial uniformity needs the full sample plan"] ] } };
}
