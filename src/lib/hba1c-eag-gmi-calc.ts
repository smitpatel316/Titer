// HbA1c conversions: estimated average glucose (ADAG), glucose
// management indicator (GMI) from mean CGM glucose, and NGSP % to
// IFCC mmol/mol (Roadmap D4-170).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface EagResult { eagMgDl: number; eagMmolL: number; tableData: TableData }
export function computeEstimatedAverageGlucose(input: { hba1cPct: number }): Result<EagResult> {
  const a1c = input?.hba1cPct;
  if (!Number.isFinite(a1c) || a1c <= 0 || a1c > 25) {
    return { ok: false, error: "HbA1c must be in (0, 25] %." };
  }
  const eagMgDl = 28.7 * a1c - 46.7;
  if (!(eagMgDl > 0)) return { ok: false, error: "HbA1c is below the ADAG equation's valid range (eAG would not be positive)." };
  const eagMmolL = eagMgDl * 0.0555;
  if (![eagMgDl, eagMmolL].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, eagMgDl, eagMmolL, tableData: {
    columns: ["HbA1c estimated average glucose", "Value"],
    rows: [["eAG", `${eagMgDl.toPrecision(4)} mg/dL (${eagMmolL.toPrecision(4)} mmol/L)`],
           ["Assumptions", `ADAG: eAG = 28.7 x HbA1c ${a1c}% - 46.7`]],
  } };
}

export interface GmiResult { gmiPct: number; tableData: TableData }
export function computeGmi(input: { meanGlucoseMgDl: number }): Result<GmiResult> {
  const mean = input?.meanGlucoseMgDl;
  if (!Number.isFinite(mean) || mean <= 0) return { ok: false, error: "Mean glucose must be positive." };
  const gmiPct = 3.31 + 0.02392 * mean;
  if (!Number.isFinite(gmiPct)) return { ok: false, error: NOT_FINITE };
  return { ok: true, gmiPct, tableData: {
    columns: ["Glucose management indicator", "Value"],
    rows: [["GMI", `${gmiPct.toFixed(2)}%`],
           ["Assumptions", `GMI = 3.31 + 0.02392 x mean glucose ${mean} mg/dL (CGM)`]],
  } };
}

export interface IfccResult { ifccMmolMol: number; tableData: TableData }
export function computeIfcc(input: { hba1cPct: number }): Result<IfccResult> {
  const a1c = input?.hba1cPct;
  if (!Number.isFinite(a1c) || a1c <= 0 || a1c > 25) {
    return { ok: false, error: "HbA1c must be in (0, 25] %." };
  }
  const ifccMmolMol = (a1c - 2.15) * 10.929;
  if (!(ifccMmolMol >= 0)) return { ok: false, error: "HbA1c is below the IFCC equation's valid range (result would be negative)." };
  if (!Number.isFinite(ifccMmolMol)) return { ok: false, error: NOT_FINITE };
  return { ok: true, ifccMmolMol, tableData: {
    columns: ["HbA1c IFCC conversion", "Value"],
    rows: [["IFCC HbA1c", `${ifccMmolMol.toPrecision(4)} mmol/mol`],
           ["Assumptions", `NGSP ${a1c}% to IFCC: (NGSP - 2.15) x 10.929`]],
  } };
}
