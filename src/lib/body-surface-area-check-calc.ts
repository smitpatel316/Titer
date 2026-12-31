// Batch 219: Mosteller body surface area from height and weight, plus dose from a per-m2 rate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBsaMosteller(input: { heightCm?: number; weightKg?: number }): Result<{ bsaM2: number; tableData: TableData }> {
  const heightCm = input?.heightCm ?? 175, weightKg = input?.weightKg ?? 70;
  if (!Number.isFinite(heightCm) || heightCm < 30 || heightCm > 300 || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 1000)
    return { ok: false, error: "Require heightCm in [30, 300], weightKg in (0, 1000]." };
  const bsaM2 = Math.sqrt((heightCm * weightKg) / 3600);
  return finiteOk({ ok: true, bsaM2, tableData: { columns: ["Body Surface Area", "Value"], rows: [["BSA Mosteller (m2)", String(Number(bsaM2.toPrecision(6)))]] } });
}
export function computeBsaDose(input: { dosePerM2?: number; bsaM2?: number }): Result<{ doseMg: number; tableData: TableData }> {
  const dosePerM2 = input?.dosePerM2 ?? 100, bsaM2 = input?.bsaM2 ?? 1.85;
  if (!Number.isFinite(dosePerM2) || dosePerM2 < 0 || dosePerM2 > 1e7 || !Number.isFinite(bsaM2) || bsaM2 <= 0 || bsaM2 > 10)
    return { ok: false, error: "Require dosePerM2 in [0, 1e7], bsaM2 in (0, 10]." };
  const doseMg = dosePerM2 * bsaM2;
  return finiteOk({ ok: true, doseMg, tableData: { columns: ["Dose from BSA", "Value"], rows: [["Dose (mg)", String(Number(doseMg.toPrecision(6)))]] } });
}
