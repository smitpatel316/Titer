// HER2 FISH (ISH) interpretation aids: HER2/CEP17 ratio, average
// HER2 copy-number group, and amplified-cell fraction. Simplified
// ASCO/CAP-style groupings with the caveat that final status needs
// the full guideline algorithm plus IHC (Roadmap D4-172).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RatioResult { ratio: number; group: string; tableData: TableData }
export function computeHer2Ratio(input: { her2PerCell: number; cep17PerCell?: number }): Result<RatioResult> {
  const her2 = input?.her2PerCell;
  const cep17 = input?.cep17PerCell ?? 2;
  if (!Number.isFinite(her2) || her2 < 0 || !Number.isFinite(cep17) || cep17 <= 0) {
    return { ok: false, error: "HER2 signals per cell must be non-negative; CEP17 must be positive." };
  }
  const ratio = her2 / cep17;
  if (!Number.isFinite(ratio)) return { ok: false, error: "Result is not finite; check input magnitudes." };
  const group = ratio >= 2
    ? (her2 >= 4 ? "Group 1 (ratio >=2, copy >=4): HER2-positive pattern"
      : "Group 2 (ratio >=2, copy <4): needs IHC correlation")
    : her2 >= 6 ? "Group 3 (ratio <2, copy >=6): HER2-positive pattern"
    : her2 >= 4 ? "Group 4 (ratio <2, copy 4-<6): needs IHC correlation"
    : "Group 5 (ratio <2, copy <4): HER2-negative pattern";
  return { ok: true, ratio, group, tableData: {
    columns: ["HER2 FISH ratio", "Value"],
    rows: [["HER2/CEP17 ratio", ratio.toPrecision(4)],
           ["Pattern", group],
           ["Assumptions", `HER2 ${her2}/cell; CEP17 ${cep17}/cell; confirm with full ASCO/CAP algorithm + IHC`]],
  } };
}

export interface CopyResult { copies: number; band: string; tableData: TableData }
export function computeHer2CopyBand(input: { her2PerCell: number }): Result<CopyResult> {
  const her2 = input?.her2PerCell;
  if (!Number.isFinite(her2) || her2 < 0) return { ok: false, error: "HER2 signals per cell must be non-negative." };
  const band = her2 >= 6 ? ">=6 copies/cell" : her2 >= 4 ? "4 to <6 copies/cell" : "<4 copies/cell";
  return { ok: true, copies: her2, band, tableData: {
    columns: ["HER2 copy-number band", "Value"],
    rows: [["Average HER2 copy number", `${her2} (${band})`],
           ["Assumptions", "Copy band alone does not set status; combine with ratio and IHC"]],
  } };
}

export interface FractionResult { pctAmplified: number; tableData: TableData }
export function computeAmplifiedFraction(input: { amplifiedCells: number; cellsCounted?: number }): Result<FractionResult> {
  const amp = input?.amplifiedCells;
  const total = input?.cellsCounted ?? 20;
  if (![amp, total].every((v) => Number.isInteger(v) && v >= 0) || total <= 0) {
    return { ok: false, error: "Cell counts must be whole numbers, non-negative, with a positive total." };
  }
  if (amp > total) return { ok: false, error: "Amplified cells cannot exceed cells counted." };
  const pctAmplified = (amp / total) * 100;
  return { ok: true, pctAmplified, tableData: {
    columns: ["HER2 amplified-cell fraction", "Value"],
    rows: [["Amplified cells", `${pctAmplified.toPrecision(4)}% (${amp}/${total})`],
           ["Assumptions", "Heterogeneity descriptor; a distinct amplified subclone is reported separately per guideline"]],
  } };
}
