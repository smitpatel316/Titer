// Tablet physical QC: friability (% weight loss, USP <1216>
// limit 1.0%), diametral tensile strength from crushing force,
// and single-tablet weight deviation (Roadmap D4-178).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface FriabilityResult { lossPct: number; passes: boolean; tableData: TableData }
export function computeFriability(input: { finalWeightG: number; initialWeightG?: number }): Result<FriabilityResult> {
  const finalW = input?.finalWeightG;
  const initialW = input?.initialWeightG ?? 6.5;
  if (!Number.isFinite(finalW) || finalW < 0 || !Number.isFinite(initialW) || initialW <= 0) {
    return { ok: false, error: "Final weight must be non-negative and initial weight positive." };
  }
  if (finalW > initialW) return { ok: false, error: "Final weight cannot exceed initial weight." };
  const lossPct = ((initialW - finalW) / initialW) * 100;
  if (!Number.isFinite(lossPct)) return { ok: false, error: NOT_FINITE };
  const passes = lossPct <= 1 + 1e-9;
  return { ok: true, lossPct, passes, tableData: {
    columns: ["Tablet friability", "Value"],
    rows: [["Weight loss", `${lossPct.toPrecision(4)}% (${passes ? "passes" : "exceeds"} 1.0% limit)`],
           ["Assumptions", `Initial ${initialW} g; final ${finalW} g; no cracked/capped tablets`]],
  } };
}

export interface TensileResult { tensileMpa: number; tableData: TableData }
export function computeTabletTensileStrength(input: {
  crushingForceN: number; diameterMm?: number; thicknessMm?: number;
}): Result<TensileResult> {
  const force = input?.crushingForceN;
  const diameter = input?.diameterMm ?? 10;
  const thickness = input?.thicknessMm ?? 4;
  if (!Number.isFinite(force) || force < 0 || ![diameter, thickness].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Crushing force must be non-negative; diameter and thickness positive." };
  }
  // Try both division orders: force/diameter overflows when diameter
  // is tiny even if thickness is huge enough to cancel it (and vice
  // versa), while the true strength stays representable.
  const tensilePrimary = ((force / diameter) / thickness / Math.PI) * 2;
  const tensileMpa = Number.isFinite(tensilePrimary) ? tensilePrimary
    : ((force / thickness) / diameter / Math.PI) * 2;
  if (!Number.isFinite(tensileMpa)) return { ok: false, error: NOT_FINITE };
  return { ok: true, tensileMpa, tableData: {
    columns: ["Tablet tensile strength", "Value"],
    rows: [["Tensile strength", `${tensileMpa.toPrecision(4)} MPa`],
           ["Assumptions", `Crushing force ${force} N; diameter ${diameter} mm; thickness ${thickness} mm; sigma = 2F/(pi D t)`]],
  } };
}

export interface WeightDevResult { deviationPct: number; tableData: TableData }
export function computeTabletWeightDeviation(input: { tabletWeightMg: number; meanWeightMg?: number }): Result<WeightDevResult> {
  const weight = input?.tabletWeightMg;
  const mean = input?.meanWeightMg ?? 500;
  if (!Number.isFinite(weight) || weight < 0 || !Number.isFinite(mean) || mean <= 0) {
    return { ok: false, error: "Tablet weight must be non-negative and mean weight positive." };
  }
  const deviationPct = ((weight - mean) / mean) * 100;
  if (!Number.isFinite(deviationPct)) return { ok: false, error: NOT_FINITE };
  return { ok: true, deviationPct, tableData: {
    columns: ["Tablet weight deviation", "Value"],
    rows: [["Deviation from mean", `${deviationPct.toPrecision(4)}%`],
           ["Assumptions", `Tablet ${weight} mg; mean ${mean} mg`]],
  } };
}
