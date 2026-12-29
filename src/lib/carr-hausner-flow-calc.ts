// Powder flowability: Carr compressibility index and Hausner
// ratio from bulk/tapped density, angle of repose from pile
// geometry, and tapped density implied by a target Carr index
// (Roadmap D4-176).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface FlowResult { carrIndex: number; hausnerRatio: number; flow: string; tableData: TableData }
export function computeCarrHausner(input: { tappedDensity: number; bulkDensity?: number }): Result<FlowResult> {
  const tapped = input?.tappedDensity;
  const bulk = input?.bulkDensity ?? 0.5;
  if (![tapped, bulk].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Bulk and tapped densities must be positive." };
  }
  if (tapped < bulk) return { ok: false, error: "Tapped density cannot be below bulk density." };
  const carrIndex = ((tapped - bulk) / tapped) * 100;
  const hausnerRatio = tapped / bulk;
  const flow = carrIndex <= 10 ? "excellent" : carrIndex <= 15 ? "good"
    : carrIndex <= 20 ? "fair" : carrIndex <= 25 ? "passable"
    : carrIndex <= 31 ? "poor" : carrIndex <= 37 ? "very poor" : "very, very poor";
  if (![carrIndex, hausnerRatio].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, carrIndex, hausnerRatio, flow, tableData: {
    columns: ["Carr index / Hausner ratio", "Value"],
    rows: [["Carr index", `${carrIndex.toPrecision(4)}% (${flow} flow)`],
           ["Hausner ratio", hausnerRatio.toPrecision(4)],
           ["Assumptions", `Bulk ${bulk} g/mL; tapped ${tapped} g/mL`]],
  } };
}

export interface ReposeResult { angleDeg: number; tableData: TableData }
export function computeAngleOfRepose(input: { pileHeightCm: number; pileRadiusCm?: number }): Result<ReposeResult> {
  const h = input?.pileHeightCm;
  const r = input?.pileRadiusCm ?? 5;
  if (!Number.isFinite(h) || h < 0 || !Number.isFinite(r) || r <= 0) {
    return { ok: false, error: "Pile height must be non-negative and radius positive." };
  }
  const angleDeg = (Math.atan(h / r) * 180) / Math.PI;
  if (!Number.isFinite(angleDeg)) return { ok: false, error: NOT_FINITE };
  return { ok: true, angleDeg, tableData: {
    columns: ["Angle of repose", "Value"],
    rows: [["Angle", `${angleDeg.toPrecision(4)} degrees`],
           ["Assumptions", `Pile height ${h} cm; radius ${r} cm; <30 excellent, >45 poor flow`]],
  } };
}

export interface TappedResult { tappedDensity: number; tableData: TableData }
export function computeTappedFromCarr(input: { carrIndexPct: number; bulkDensity?: number }): Result<TappedResult> {
  const carr = input?.carrIndexPct;
  const bulk = input?.bulkDensity ?? 0.5;
  if (!Number.isFinite(carr) || carr < 0 || carr >= 100) {
    return { ok: false, error: "Carr index must lie in [0, 100) %." };
  }
  if (!Number.isFinite(bulk) || bulk <= 0) return { ok: false, error: "Bulk density must be positive." };
  const tappedDensity = bulk / (1 - carr / 100);
  if (!Number.isFinite(tappedDensity)) return { ok: false, error: NOT_FINITE };
  return { ok: true, tappedDensity, tableData: {
    columns: ["Tapped density from Carr index", "Value"],
    rows: [["Tapped density", `${tappedDensity.toPrecision(4)} g/mL`],
           ["Assumptions", `Bulk ${bulk} g/mL; Carr index ${carr}%`]],
  } };
}
