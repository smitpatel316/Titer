// USP <905> uniformity of dosage units: acceptance value
// AV = |M - Xbar| + k*s (k = 2.4 for n = 10, 2.0 for n = 30;
// M is Xbar clamped to [98.5, 101.5] % label claim), the largest
// SD still passing L1 = 15.0, and a single unit's deviation from M
// for the stage-2 (L2) unit-range check (Roadmap D4-174).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";
const referenceM = (meanPct: number) => Math.min(101.5, Math.max(98.5, meanPct));

export interface AvResult { acceptanceValue: number; passesL1: boolean; tableData: TableData }
export function computeContentUniformityAv(input: {
  meanPct: number; sdPct?: number; n?: number;
}): Result<AvResult> {
  const mean = input?.meanPct;
  const sd = input?.sdPct ?? 2;
  const n = input?.n ?? 10;
  if (!Number.isFinite(mean) || mean <= 0 || !Number.isFinite(sd) || sd < 0) {
    return { ok: false, error: "Mean (% label claim) must be positive and SD non-negative." };
  }
  if (n !== 10 && n !== 30) return { ok: false, error: "USP <905> stages use n = 10 or n = 30 units." };
  const k = n === 10 ? 2.4 : 2.0;
  const acceptanceValue = Math.abs(referenceM(mean) - mean) + k * sd;
  if (!Number.isFinite(acceptanceValue)) return { ok: false, error: NOT_FINITE };
  const passesL1 = acceptanceValue <= 15;
  return { ok: true, acceptanceValue, passesL1, tableData: {
    columns: ["USP <905> acceptance value", "Value"],
    rows: [["Acceptance value", `${acceptanceValue.toPrecision(4)} (${passesL1 ? "passes" : "exceeds"} L1 = 15.0)`],
           ["Assumptions", `Mean ${mean}% LC; SD ${sd}%; n = ${n} (k = ${k}); M = ${referenceM(mean)}%`]],
  } };
}

export interface MaxSdResult { maxSdPct: number; tableData: TableData }
export function computeMaxSdForAv(input: { meanPct: number; n?: number }): Result<MaxSdResult> {
  const mean = input?.meanPct;
  const n = input?.n ?? 10;
  if (!Number.isFinite(mean) || mean <= 0) return { ok: false, error: "Mean (% label claim) must be positive." };
  if (n !== 10 && n !== 30) return { ok: false, error: "USP <905> stages use n = 10 or n = 30 units." };
  const k = n === 10 ? 2.4 : 2.0;
  const maxSdPct = (15 - Math.abs(referenceM(mean) - mean)) / k;
  if (!Number.isFinite(maxSdPct)) return { ok: false, error: NOT_FINITE };
  return { ok: true, maxSdPct, tableData: {
    columns: ["USP <905> maximum SD at L1", "Value"],
    rows: [["Largest SD passing L1", maxSdPct >= 0 ? `${maxSdPct.toPrecision(4)}% LC` : "none: mean alone exceeds L1"],
           ["Assumptions", `Mean ${mean}% LC; n = ${n} (k = ${k}); L1 = 15.0`]],
  } };
}

export interface UnitResult { deviationPct: number; withinStage2: boolean; tableData: TableData }
export function computeUnitDeviation(input: { unitPct: number; referenceMPct?: number }): Result<UnitResult> {
  const unit = input?.unitPct;
  const m = input?.referenceMPct ?? 100;
  if (!Number.isFinite(unit) || unit < 0 || !Number.isFinite(m) || m <= 0) {
    return { ok: false, error: "Unit content must be non-negative and reference M positive." };
  }
  const deviationPct = ((unit - m) / m) * 100;
  const withinStage2 = Math.abs(deviationPct) <= 25;
  if (!Number.isFinite(deviationPct)) return { ok: false, error: NOT_FINITE };
  return { ok: true, deviationPct, withinStage2, tableData: {
    columns: ["USP <905> unit deviation (stage 2)", "Value"],
    rows: [["Deviation from M", `${deviationPct.toPrecision(4)}% (${withinStage2 ? "within" : "outside"} M +/- 25%)`],
           ["Assumptions", `Unit ${unit}% LC; M = ${m}% LC; stage 2 also needs AV <= 25.0 at n = 30`]],
  } };
}
