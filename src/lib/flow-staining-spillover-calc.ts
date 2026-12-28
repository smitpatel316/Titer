// Flow Cytometry Staining Index & Spillover Spreading (Roadmap D4-64).
// Staining index SI = (MFI_pos - MFI_neg) / (2 * rSD_neg); spillover
// coefficient from a single-stain control and the spreading it adds to
// the secondary detector (sqrt of spillover-scaled primary variance).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type StainingResult =
  | { ok: true; stainingIndex: number; separation: number; tableData: TableData }
  | { ok: false; error: string };

export function computeStainingIndex(input: {
  posMedian: number; negMedian: number; negRsd: number;
}): StainingResult {
  const { posMedian, negMedian, negRsd } = input;
  if (![posMedian, negMedian, negRsd].every(Number.isFinite))
    return { ok: false, error: "Positive/negative medians and negative rSD must be finite." };
  if (!(negRsd > 0)) return { ok: false, error: "Negative-population rSD must be > 0." };
  if (!(posMedian > negMedian))
    return { ok: false, error: "Positive median must exceed negative median (no resolved positive population)." };
  const stainingIndex = (posMedian - negMedian) / (2 * negRsd);
  const separation = (posMedian - negMedian) / negRsd;
    if (![stainingIndex, separation].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true, stainingIndex, separation,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Staining index", stainingIndex.toFixed(3), "(MFI_pos - MFI_neg) / (2 x rSD_neg)"],
        ["Separation (rSD units)", separation.toFixed(3), "distance between medians in negative rSDs"],
      ],
    },
  };
}

export type SpilloverResult =
  | {
      ok: true; spilloverPct: number; spreadingSd: number;
      resolutionLossPct: number; tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSpillover(input: {
  primaryMedian: number; secondaryMedian: number;
  /** Legacy single background, used for both detectors when the
   * per-detector unstained medians below are not supplied. */
  unstainedMedian?: number;
  unstainedPrimaryMedian?: number; unstainedSecondaryMedian?: number;
  primaryRsd: number; secondaryNegRsd: number;
}): SpilloverResult {
  const { primaryMedian, secondaryMedian, primaryRsd, secondaryNegRsd } = input;
  // Each detector's signal is background-subtracted with its OWN
  // unstained median (CodeRabbit #817): the secondary detector's
  // background can differ by an order of magnitude from the primary's.
  const unstainedPrimary = input.unstainedPrimaryMedian ?? input.unstainedMedian;
  const unstainedSecondary = input.unstainedSecondaryMedian ?? input.unstainedMedian;
  if (unstainedPrimary === undefined || unstainedSecondary === undefined
    || ![primaryMedian, secondaryMedian, unstainedPrimary, unstainedSecondary, primaryRsd, secondaryNegRsd].every(Number.isFinite))
    return { ok: false, error: "All medians and rSDs must be finite." };
  if (!(primaryMedian > unstainedPrimary))
    return { ok: false, error: "Primary median must exceed its unstained median (single-stain control not resolved)." };
  if (!(primaryRsd > 0) || !(secondaryNegRsd > 0))
    return { ok: false, error: "Primary and secondary rSDs must be > 0." };
  const spill = (secondaryMedian - unstainedSecondary) / (primaryMedian - unstainedPrimary);
  if (spill < 0)
    return { ok: false, error: "Secondary median is below its unstained median; spillover coefficient would be negative." };
  // Spreading: variance added in the secondary detector scales with the
  // spillover coefficient times the primary signal spread.
  const spreadingSd = Math.sqrt(secondaryNegRsd ** 2 + (spill * primaryRsd) ** 2);
  const resolutionLossPct = (spreadingSd / secondaryNegRsd - 1) * 100;
    if (![spill, spreadingSd, resolutionLossPct].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true, spilloverPct: spill * 100, spreadingSd, resolutionLossPct,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Spillover coefficient", `${(spill * 100).toFixed(2)}%`, "single-stain control, secondary / primary signal"],
        ["Secondary spread after spillover", spreadingSd.toFixed(2), "rSD units, quadrature with primary spread"],
        ["Resolution loss", `${resolutionLossPct.toFixed(1)}%`, "increase in secondary negative width"],
      ],
    },
  };
}
