// Batch 220: Glucose-corrected sodium (1.6 mEq/L per 100 mg/dL above 100), plus glucose implied by a correction.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCsnCorrected(input: { measuredSodiumMeqL?: number, glucoseMgDl?: number }): Result<{ correctedSodiumMeqL: number; tableData: TableData }> {
  const measuredSodiumMeqL = input?.measuredSodiumMeqL ?? 130, glucoseMgDl = input?.glucoseMgDl ?? 400;
  if (!Number.isFinite(measuredSodiumMeqL) || measuredSodiumMeqL < 0 || measuredSodiumMeqL > 300 || !Number.isFinite(glucoseMgDl) || glucoseMgDl < 0 || glucoseMgDl > 100000)
    return { ok: false, error: "Require measuredSodiumMeqL in [0, 300], glucoseMgDl in [0, 100000]." };
  // Correction applies only above 100 mg/dL; normal/low glucose
  // leaves measured sodium unchanged instead of erroring.
  const correctedSodiumMeqL = measuredSodiumMeqL + 1.6 * (Math.max(0, glucoseMgDl - 100) / 100);
  return finiteOk({ ok: true, correctedSodiumMeqL, tableData: { columns: ["Corrected Sodium", "Value"], rows: [["Corrected sodium (mEq/L)", String(Number(correctedSodiumMeqL.toPrecision(6)))]] } });
}
export function computeCsnGlucose(input: { correctedSodiumMeqL?: number, measuredSodiumMeqL?: number }): Result<{ glucoseMgDl: number; tableData: TableData }> {
  const correctedSodiumMeqL = input?.correctedSodiumMeqL ?? 134.8, measuredSodiumMeqL = input?.measuredSodiumMeqL ?? 130;
  if (!Number.isFinite(correctedSodiumMeqL) || correctedSodiumMeqL < 0 || correctedSodiumMeqL > 300 || !Number.isFinite(measuredSodiumMeqL) || measuredSodiumMeqL < 0 || measuredSodiumMeqL > 300)
    return { ok: false, error: "Require correctedSodiumMeqL in [0, 300], measuredSodiumMeqL in [0, 300]." };
  if (correctedSodiumMeqL < measuredSodiumMeqL) return { ok: false, error: "Corrected sodium cannot be below measured sodium in this correction." };
  const glucoseMgDl = 100 + ((correctedSodiumMeqL - measuredSodiumMeqL) / 1.6) * 100;
  return finiteOk({ ok: true, glucoseMgDl, tableData: { columns: ["Implied Glucose", "Value"], rows: [["Glucose (mg/dL)", String(Number(glucoseMgDl.toPrecision(6)))]] } });
}
