// Linezolid PK/TDM dosing, trough adjustment & AUC24/MIC target check (Roadmap D4-261).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Display helper: a small nonzero value must not render as zero
// (sweep195 display-zeroing bundle); fall back to 3 significant
// figures when fixed decimals would erase it.
function fmt(v: number, digits: number): string {
  if (v !== 0 && Math.abs(v) < 0.5 * 10 ** -digits) return v.toPrecision(3);
  return v.toFixed(digits);
}


export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LinezolidStartResult {
  doseMg: number;
  interval: string;
  tableData: TableData;
}

export function computeLinezolidStartDose(input: {
  weightKg: number;
  mgPerKg?: number;
}): Result<LinezolidStartResult> {
  const weightKg = input?.weightKg;
  const mgPerKg = input?.mgPerKg ?? 10;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(mgPerKg) || mgPerKg <= 0) {
    return { ok: false, error: "Require weight > 0 kg and mg/kg > 0." };
  }
  const rawDose = weightKg * mgPerKg;
  const doseMg = Math.min(600, rawDose);
  const interval = weightKg >= 40 ? "q12h (adult cap 600 mg)" : "q8h (pediatric)";
  const tableData: TableData = {
    columns: ["Linezolid Starting Regimen", "Value"],
    rows: [
      ["Weight / Cap Rule", `${weightKg} kg (${fmt(rawDose, 0)} mg uncapped)`],
      ["Suggested Dose", `${fmt(doseMg, 0)} mg ${interval}`],
      // Sweep195: interval is a weight proxy (39.9 kg -> q8h,
      // 40 kg -> q12h); labelled regimens are age-based.
      ["Note", "Interval chosen by weight proxy; confirm the age-based labelled regimen (pediatric q8h vs adult q12h)."],
    ],
  };
  return finiteOk({ ok: true, doseMg, interval, tableData });
}

export interface LinezolidTroughResult {
  newDailyMg: number;
  inBand: boolean;
  warning: string | null;
  tableData: TableData;
}

export function computeLinezolidTroughAdjust(input: {
  currentDailyMg: number;
  measuredTroughMgL: number;
  targetTroughMgL?: number;
}): Result<LinezolidTroughResult> {
  const currentDailyMg = input?.currentDailyMg;
  const measuredTroughMgL = input?.measuredTroughMgL;
  const targetTroughMgL = input?.targetTroughMgL ?? 4;
  if (
    !Number.isFinite(currentDailyMg) || currentDailyMg <= 0 ||
    !Number.isFinite(measuredTroughMgL) || measuredTroughMgL <= 0 ||
    !Number.isFinite(targetTroughMgL) || targetTroughMgL <= 0
  ) {
    return { ok: false, error: "Require current daily dose, measured trough, and target trough > 0." };
  }
  const inBand = measuredTroughMgL >= 2 && measuredTroughMgL <= 8;
  const newDailyMg = currentDailyMg * (targetTroughMgL / measuredTroughMgL);
  // Sweep195: uncapped proportional adjustment suggested e.g.
  // 4800 mg/day (4x the 1200 mg/day labelled maximum) with no
  // warning; Batch 155 engine also lacked finiteOk.
  const warning =
    newDailyMg > 1200
      ? "Proportional dose exceeds the 1200 mg/day labelled maximum; do not exceed it without specialist review (myelosuppression/neuropathy risk). Verify trough timing and adherence."
      : null;
  const tableData: TableData = {
    columns: ["Linezolid Trough TDM (2–8 mg/L)", "Value"],
    rows: [
      ["Measured Cmin", `${measuredTroughMgL.toFixed(2)} mg/L (${inBand ? "In band" : "Out of band"})`],
      ["Proportional Daily Dose", `${fmt(newDailyMg, 0)} mg/day`],
      ...(warning ? [["Warning", warning] as [string, string]] : []),
    ],
  };
  return finiteOk({ ok: true, newDailyMg, inBand, warning, tableData });
}

export interface LinezolidAucMicResult {
  aucMicRatio: number;
  meetsTarget: boolean;
  tableData: TableData;
}

export function computeLinezolidAucMic(input: {
  auc24MgHrL: number;
  micMgL: number;
  targetRatio?: number;
}): Result<LinezolidAucMicResult> {
  const auc24MgHrL = input?.auc24MgHrL;
  const micMgL = input?.micMgL;
  const targetRatio = input?.targetRatio ?? 80;
  if (
    !Number.isFinite(auc24MgHrL) || auc24MgHrL <= 0 ||
    !Number.isFinite(micMgL) || micMgL <= 0 ||
    !Number.isFinite(targetRatio) || targetRatio <= 0
  ) {
    return { ok: false, error: "Require AUC24, MIC, and target ratio > 0." };
  }
  const aucMicRatio = auc24MgHrL / micMgL;
  const meetsTarget = aucMicRatio >= targetRatio;
  const tableData: TableData = {
    columns: ["Linezolid AUC24/MIC Target", "Value"],
    rows: [
      ["AUC24 / MIC Ratio", aucMicRatio.toFixed(1)],
      [`Target (>= ${targetRatio})`, meetsTarget ? "ATTAINED" : "BELOW TARGET"],
    ],
  };
  return finiteOk({ ok: true, aucMicRatio, meetsTarget, tableData });
}
