// Liver severity scores: MELD (bilirubin/INR/creatinine, labs
// floored at 1.0, creatinine capped at 4.0, score bounded 6-40),
// MELD-Na (sodium clamped 125-137, applied when MELD > 11), and
// Child-Pugh class from total points (Roadmap D4-175).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface MeldResult { meld: number; tableData: TableData }
export function computeMeld(input: {
  bilirubinMgDl: number; inr?: number; creatinineMgDl?: number; dialysis?: boolean;
}): Result<MeldResult> {
  const bili = input?.bilirubinMgDl;
  const inr = input?.inr ?? 1.5;
  const creatRaw = input?.creatinineMgDl ?? 1.2;
  if (input?.dialysis !== undefined && typeof input.dialysis !== "boolean") {
    return { ok: false, error: "Dialysis must be a boolean." };
  }
  if (![bili, inr, creatRaw].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Bilirubin, INR and creatinine must be positive." };
  }
  const creat = input?.dialysis ? 4 : Math.min(4, Math.max(1, creatRaw));
  const raw = 3.78 * Math.log(Math.max(1, bili))
    + 11.2 * Math.log(Math.max(1, inr))
    + 9.57 * Math.log(creat) + 6.43;
  const meld = Math.min(40, Math.max(6, Math.round(raw)));
  if (!Number.isFinite(meld)) return { ok: false, error: NOT_FINITE };
  return { ok: true, meld, tableData: {
    columns: ["MELD score", "Value"],
    rows: [["MELD", String(meld)],
           ["Assumptions", `Bilirubin ${bili} mg/dL; INR ${inr}; creatinine ${creatRaw} mg/dL${input?.dialysis ? " (dialysis at least twice in prior week or 24h CVVHD: creatinine set to 4.0)" : ""}; labs floored at 1.0, score bounded 6-40`]],
  } };
}

export interface MeldNaResult { meldNa: number; tableData: TableData }
export function computeMeldNa(input: { sodiumMmolL: number; meld?: number }): Result<MeldNaResult> {
  const naRaw = input?.sodiumMmolL;
  const meld = input?.meld ?? 20;
  if (!Number.isFinite(naRaw) || naRaw <= 0) return { ok: false, error: "Sodium must be positive." };
  if (!Number.isInteger(meld) || meld < 6 || meld > 40) return { ok: false, error: "MELD must be an integer in [6, 40]." };
  const na = Math.min(137, Math.max(125, naRaw));
  const raw = meld > 11
    ? meld + 1.32 * (137 - na) - 0.033 * meld * (137 - na)
    : meld;
  const meldNa = Math.min(40, Math.max(6, Math.round(raw)));
  if (!Number.isFinite(meldNa)) return { ok: false, error: NOT_FINITE };
  return { ok: true, meldNa, tableData: {
    columns: ["MELD-Na score", "Value"],
    rows: [["MELD-Na", String(meldNa)],
           ["Assumptions", `MELD ${meld}; sodium ${naRaw} mmol/L (clamped to ${na}); correction applies only when MELD > 11`]],
  } };
}

export interface ChildPughResult { points: number; klass: string; tableData: TableData }
export function computeChildPughClass(input: { points: number }): Result<ChildPughResult> {
  const points = input?.points;
  if (!Number.isInteger(points) || points < 5 || points > 15) {
    return { ok: false, error: "Child-Pugh total points must be an integer in [5, 15]." };
  }
  const klass = points <= 6 ? "A" : points <= 9 ? "B" : "C";
  return { ok: true, points, klass, tableData: {
    columns: ["Child-Pugh class", "Value"],
    rows: [["Class", `${klass} (${points} points)`],
           ["Assumptions", "A = 5-6, B = 7-9, C = 10-15 points (bilirubin, albumin, INR, ascites, encephalopathy)"]],
  } };
}
