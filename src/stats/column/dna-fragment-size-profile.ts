// DNA fragment size profile from electropherogram bins: mass-weighted
// mean/median size and fraction at or above a threshold (S2-248).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface FragmentBin { sizeBp: number; mass: number }
export function parseFragmentText(raw: string): Result<{ bins: FragmentBin[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const bins: FragmentBin[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^size\s*[,;\t ]\s*mass$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be size (bp), mass.` };
    bins.push({ sizeBp: Number(parts[0]), mass: Number(parts[1]) });
  }
  if (bins.length < 2) return { ok: false, error: "Provide at least 2 size bins." };
  return { ok: true, bins };
}
export interface FragmentResult { weightedMeanBp: number; weightedMedianBp: number; pctAtOrAbove: number; tableData: TableData }
export function computeFragmentProfile(input: { bins: FragmentBin[]; thresholdBp?: number }): Result<FragmentResult> {
  const bins = input?.bins; const threshold = input?.thresholdBp ?? 1000;
  if (!Array.isArray(bins) || bins.length < 2) return { ok: false, error: "Provide at least 2 size bins." };
  if (bins.length > 50000) return { ok: false, error: "At most 50000 bins are supported." };
  if (!Number.isFinite(threshold) || threshold <= 0) return { ok: false, error: "Threshold must be positive (bp)." };
  if (bins.some((b) => !(Number.isFinite(b?.sizeBp) && b.sizeBp > 0) || !(Number.isFinite(b?.mass) && b.mass >= 0)))
    return { ok: false, error: "Sizes must be positive and masses non-negative." };
  const maxMass = bins.reduce((a, b) => Math.max(a, b.mass), 0);
  if (!(maxMass > 0)) return { ok: false, error: "Total mass must be positive." };
  // Normalize by the largest mass first: raw mass sums/products
  // overflow to Infinity/NaN for large-but-finite masses.
  const sorted = [...bins].sort((a, b) => a.sizeBp - b.sizeBp)
    .map((b) => ({ sizeBp: b.sizeBp, w: b.mass / maxMass }));
  const totalW = sorted.reduce((a, b) => a + b.w, 0);
  const weightedMeanBp = sorted.reduce((a, b) => a + b.sizeBp * (b.w / totalW), 0);
  let cum = 0, weightedMedianBp = sorted[sorted.length - 1].sizeBp;
  for (const b of sorted) { cum += b.w; if (cum >= totalW / 2) { weightedMedianBp = b.sizeBp; break; } }
  const pctAtOrAbove = 100 * sorted.filter((b) => b.sizeBp >= threshold)
    .reduce((a, b) => a + b.w, 0) / totalW;
  if (![weightedMeanBp, weightedMedianBp, pctAtOrAbove].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, weightedMeanBp, weightedMedianBp, pctAtOrAbove, tableData: {
    columns: ["DNA fragment size profile", "Value"],
    rows: [["Mass-weighted mean (bp)", weightedMeanBp.toPrecision(5)],
      ["Mass-weighted median (bp)", String(weightedMedianBp)],
      [`Mass >= ${threshold} bp (%)`, pctAtOrAbove.toPrecision(4)],
      ["Note", "Bin mass as given (fluorescence/molarity proxy); median is the bin crossing half mass"]],
  } };
}
