// Batch 219: Waist-to-height ratio with the keep-waist-under-half-height band, plus maximum waist for a ratio of 0.5.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const heightOk = (cm: number) => Number.isFinite(cm) && cm >= 50 && cm <= 300;
export function computeWhtRatio(input: { waistCm?: number; heightCm?: number }): Result<{ ratio: number; band: string; tableData: TableData }> {
  const waistCm = input?.waistCm ?? 80, heightCm = input?.heightCm ?? 175;
  if (!Number.isFinite(waistCm) || waistCm <= 0 || waistCm > 500 || !heightOk(heightCm))
    return { ok: false, error: "Require waistCm in (0, 500], heightCm in [50, 300]." };
  const ratio = waistCm / heightCm;
  const band = ratio < 0.5 ? "Under half height (< 0.5)" : ratio < 0.6 ? "Increased risk (0.5 to <0.6)" : "High risk (>= 0.6)";
  return finiteOk({ ok: true, ratio, band, tableData: { columns: ["Waist-to-Height Ratio", "Value"], rows: [["Ratio", String(Number(ratio.toPrecision(6)))], ["Band", band]] } });
}
export function computeWhtMax(input: { heightCm?: number }): Result<{ maxWaistCm: number; tableData: TableData }> {
  const heightCm = input?.heightCm ?? 175;
  if (!heightOk(heightCm)) return { ok: false, error: "Require heightCm in [50, 300]." };
  const maxWaistCm = heightCm / 2;
  return finiteOk({ ok: true, maxWaistCm, tableData: { columns: ["Maximum Waist", "Value"], rows: [["Max waist for 0.5 (cm)", maxWaistCm.toFixed(1)]] } });
}
