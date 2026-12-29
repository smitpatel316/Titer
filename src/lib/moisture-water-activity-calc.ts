// Moisture QC: loss on drying, dry-basis moisture from wet-basis,
// and water-activity microbial-risk band (Roadmap D4-180).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface LodResult { lodPct: number; tableData: TableData }
export function computeLossOnDrying(input: { finalWeightG: number; initialWeightG?: number }): Result<LodResult> {
  const finalW = input?.finalWeightG;
  const initialW = input?.initialWeightG ?? 10;
  if (![finalW, initialW].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Sample weights must be positive." };
  }
  if (finalW > initialW) return { ok: false, error: "Final weight cannot exceed initial weight." };
  const lodPct = ((initialW - finalW) / initialW) * 100;
  if (!Number.isFinite(lodPct)) return { ok: false, error: NOT_FINITE };
  return { ok: true, lodPct, tableData: {
    columns: ["Loss on drying", "Value"],
    rows: [["LOD", `${lodPct.toFixed(2)}% w/w`],
           ["Assumptions", `Initial ${initialW} g; final ${finalW} g`]],
  } };
}

export interface DryBasisResult { dryBasisPct: number; tableData: TableData }
export function computeDryBasisMoisture(input: { wetBasisPct: number }): Result<DryBasisResult> {
  const wet = input?.wetBasisPct;
  if (!Number.isFinite(wet) || wet < 0 || wet >= 100) {
    return { ok: false, error: "Wet-basis moisture must lie in [0, 100) %." };
  }
  const dryBasisPct = (wet / (100 - wet)) * 100;
  if (!Number.isFinite(dryBasisPct)) return { ok: false, error: NOT_FINITE };
  return { ok: true, dryBasisPct, tableData: {
    columns: ["Dry-basis moisture", "Value"],
    rows: [["Dry-basis moisture", `${dryBasisPct.toFixed(2)}%`],
           ["Assumptions", `Wet-basis ${wet}% converted: wet/(100-wet) x 100`]],
  } };
}

export interface AwResult { aw: number; band: string; tableData: TableData }
export function computeWaterActivityBand(input: { waterActivity: number }): Result<AwResult> {
  const aw = input?.waterActivity;
  if (!Number.isFinite(aw) || aw < 0 || aw > 1) {
    return { ok: false, error: "Water activity must lie in [0, 1]." };
  }
  const band = aw >= 0.91 ? "most bacteria can grow"
    : aw >= 0.88 ? "most yeasts can grow"
    : aw >= 0.8 ? "most moulds can grow"
    : aw >= 0.6 ? "xerophilic moulds / osmophilic yeasts only"
    : "no microbial growth expected";
  return { ok: true, aw, band, tableData: {
    columns: ["Water activity band", "Value"],
    rows: [["Water activity", `${aw.toFixed(3)} (${band})`],
           ["Assumptions", "Approximate minimum aw: bacteria 0.91, yeasts 0.88, moulds 0.80, xerophiles 0.60"]],
  } };
}
