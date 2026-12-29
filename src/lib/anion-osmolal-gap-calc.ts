// Anion gap (with albumin correction), calculated serum
// osmolality and osmolal gap (Roadmap D4-177).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface AnionGapResult { anionGap: number; correctedGap: number; tableData: TableData }
export function computeAnionGap(input: {
  sodium: number; chloride?: number; bicarbonate?: number; albuminGdl?: number;
}): Result<AnionGapResult> {
  const na = input?.sodium;
  const cl = input?.chloride ?? 100;
  const hco3 = input?.bicarbonate ?? 24;
  const albumin = input?.albuminGdl ?? 4;
  if (![na, cl, hco3, albumin].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Electrolytes and albumin must be positive." };
  }
  const anionGap = na - (cl + hco3);
  const correctedGap = anionGap + 2.5 * (4 - albumin);
  if (![anionGap, correctedGap].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, anionGap, correctedGap, tableData: {
    columns: ["Anion gap", "Value"],
    rows: [["Anion gap", `${anionGap.toPrecision(4)} mEq/L (albumin-corrected ${correctedGap.toPrecision(4)})`],
           ["Assumptions", `Na ${na}, Cl ${cl}, HCO3 ${hco3} mmol/L; albumin ${albumin} g/dL; reference roughly 8-16 without K`]],
  } };
}

export interface OsmolalityResult { calculatedOsm: number; tableData: TableData }
export function computeCalculatedOsmolality(input: {
  sodium: number; glucoseMgDl?: number; bunMgDl?: number; ethanolMgDl?: number;
}): Result<OsmolalityResult> {
  const na = input?.sodium;
  const glucose = input?.glucoseMgDl ?? 90;
  const bun = input?.bunMgDl ?? 14;
  const ethanol = input?.ethanolMgDl ?? 0;
  if (![na, glucose, bun].every((v) => Number.isFinite(v) && v > 0)
    || !Number.isFinite(ethanol) || ethanol < 0) {
    return { ok: false, error: "Sodium, glucose and BUN must be positive; ethanol non-negative." };
  }
  const calculatedOsm = 2 * na + glucose / 18 + bun / 2.8 + ethanol / 4.6;
  if (!Number.isFinite(calculatedOsm)) return { ok: false, error: NOT_FINITE };
  return { ok: true, calculatedOsm, tableData: {
    columns: ["Calculated serum osmolality", "Value"],
    rows: [["Calculated osmolality", `${calculatedOsm.toPrecision(4)} mOsm/kg`],
           ["Assumptions", `2xNa ${na} + glucose ${glucose}/18 + BUN ${bun}/2.8${ethanol ? ` + ethanol ${ethanol}/4.6` : ""}`]],
  } };
}

export interface OsmGapResult { osmolalGap: number; tableData: TableData }
export function computeOsmolalGap(input: { measuredOsm: number; calculatedOsm?: number }): Result<OsmGapResult> {
  const measured = input?.measuredOsm;
  const calculated = input?.calculatedOsm ?? 285;
  if (![measured, calculated].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Measured and calculated osmolality must be positive." };
  }
  const osmolalGap = measured - calculated;
  if (!Number.isFinite(osmolalGap)) return { ok: false, error: NOT_FINITE };
  return { ok: true, osmolalGap, tableData: {
    columns: ["Osmolal gap", "Value"],
    rows: [["Osmolal gap", `${osmolalGap.toPrecision(4)} mOsm/kg`],
           ["Assumptions", `Measured ${measured} - calculated ${calculated} mOsm/kg; gap >10 suggests unmeasured osmoles`]],
  } };
}
