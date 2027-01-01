// Batch 225: Ejection fraction percent from stroke and end-diastolic volumes, plus stroke volume from percent and end-diastolic volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent strictly below 100 must not display as exactly
// the cap at 6 sig figs; keep enough digits (sweep205).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computeEfpPercent(input: { strokeVolumeMl?: number, endDiastolicVolumeMl?: number }): Result<{ ejectionFractionPercent: number; tableData: TableData }> {
  const strokeVolumeMl = input?.strokeVolumeMl ?? 60, endDiastolicVolumeMl = input?.endDiastolicVolumeMl ?? 120;
  if (!(strokeVolumeMl >= 0 && strokeVolumeMl <= 10000 && endDiastolicVolumeMl > 0 && endDiastolicVolumeMl <= 10000 && strokeVolumeMl <= endDiastolicVolumeMl))
    return { ok: false, error: "Require stroke volume in [0, 10000] mL, end-diastolic volume in (0, 10000] mL, and stroke volume <= end-diastolic volume." };
  const ejectionFractionPercent = 100 * strokeVolumeMl / endDiastolicVolumeMl;
  return finiteOk({ ok: true, ejectionFractionPercent, tableData: { columns: ["Ejection Fraction Percent", "Value"], rows: [["Ejection fraction (%)", fmtBounded(ejectionFractionPercent)]] } });
}
export function computeEfpStroke(input: { ejectionFractionPercent?: number, endDiastolicVolumeMl?: number }): Result<{ strokeVolumeMl: number; tableData: TableData }> {
  const ejectionFractionPercent = input?.ejectionFractionPercent ?? 50, endDiastolicVolumeMl = input?.endDiastolicVolumeMl ?? 120;
  if (!(ejectionFractionPercent >= 0 && ejectionFractionPercent <= 100 && endDiastolicVolumeMl > 0 && endDiastolicVolumeMl <= 10000))
    return { ok: false, error: "Require ejection fraction percent in [0, 100] and end-diastolic volume in (0, 10000] mL." };
  const strokeVolumeMl = ejectionFractionPercent * endDiastolicVolumeMl / 100;
  return finiteOk({ ok: true, strokeVolumeMl, tableData: { columns: ["Ejection Fraction Percent", "Value"], rows: [["Stroke volume (mL)", fmt(strokeVolumeMl)]] } });
}
