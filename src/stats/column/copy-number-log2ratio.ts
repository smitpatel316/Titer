// Copy-number segments from log2 ratios: length-weighted mean
// log2 ratio, gain/loss/amplification/deletion calls at standard
// thresholds, and fraction of the profile altered (Roadmap S2-242).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface CnSegment { log2Ratio: number; lengthKb: number }

export function parseCnSegmentText(raw: string): Result<{ segments: CnSegment[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const segments: CnSegment[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must be: log2 ratio, length kb.` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    segments.push({ log2Ratio: Number(parts[0]), lengthKb: Number(parts[1]) });
  }
  if (segments.length < 3) return { ok: false, error: "Provide at least 3 segments." };
  return { ok: true, segments };
}

export interface CnResult {
  segments: number;
  weightedMeanLog2: number;
  fractionAltered: number;
  amplifications: number;
  deletions: number;
  tableData: TableData;
}

export function computeCopyNumberLog2(input: { segments: CnSegment[] }): Result<CnResult> {
  const segments = input?.segments;
  if (!Array.isArray(segments) || segments.length < 3) return { ok: false, error: "Provide at least 3 segments." };
  if (segments.length > 50000) return { ok: false, error: "At most 50000 segments are supported." };
  if (segments.some((s) => !Number.isFinite(s?.log2Ratio) || !Number.isFinite(s?.lengthKb) || s.lengthKb <= 0)) {
    return { ok: false, error: "Log2 ratios must be finite and lengths positive." };
  }
  // Normalize lengths by the maximum: weighted mean and altered fraction
  // are length-scale-invariant, but raw sums overflow at 1e308 kb and
  // underflow at 1e-308 kb. Shift log2 ratios by the first segment so a
  // large common offset does not cancel in the weighted sum.
  const maxLen = Math.max(...segments.map((s) => s.lengthKb));
  const totalNorm = segments.reduce((a, s) => a + s.lengthKb / maxLen, 0);
  const totalLen = totalNorm * maxLen;
  // Midpoint shift, not the first segment: log2 - first overflows
  // for segments near +1e308 and -1e308 with a representable mean.
  const refLog2 = Math.min(...segments.map((s) => s.log2Ratio)) / 2
    + Math.max(...segments.map((s) => s.log2Ratio)) / 2;
  const weightedMeanLog2 = refLog2 + segments.reduce(
    (a, s) => a + (s.log2Ratio - refLog2) * (s.lengthKb / maxLen), 0) / totalNorm;
  const alteredNorm = segments.filter((s) => Math.abs(s.log2Ratio) >= 0.3)
    .reduce((a, s) => a + s.lengthKb / maxLen, 0);
  const fractionAltered = alteredNorm / totalNorm;
  const amplifications = segments.filter((s) => s.log2Ratio >= 1).length;
  const deletions = segments.filter((s) => s.log2Ratio <= -1).length;
  if (![weightedMeanLog2, fractionAltered].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["Copy-number log2 ratio segments", "Value"],
    rows: [
      ["Segments / total length", `${segments.length} / ${Number.isFinite(totalLen) ? totalLen.toFixed(0) + " kb" : totalNorm.toPrecision(5) + " x " + maxLen.toExponential(2) + " kb"}`],
      ["Length-weighted mean log2 ratio", weightedMeanLog2.toPrecision(4)],
      ["Fraction altered (|log2| >= 0.3)", fractionAltered.toPrecision(4)],
      ["Amplifications (log2 >= 1) / deletions (log2 <= -1)", `${amplifications} / ${deletions}`],
    ],
  };
  return { ok: true, segments: segments.length, weightedMeanLog2, fractionAltered, amplifications, deletions, tableData };
}
