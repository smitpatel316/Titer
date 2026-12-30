// Continuous Tanimoto (extended Jaccard) similarity and distance (Roadmap S2-409).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTanimotoText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must be non-zero." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeTanimotoSim(input: { groupA: number[]; groupB: number[] }): Result<{
  tanimotoSim: number; tanimotoDist: number; nDims: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  let maxAbs = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > maxAbs) maxAbs = a[i];
    if (b[i] > maxAbs) maxAbs = b[i];
  }
  if (maxAbs <= 0 || a.every((v) => v === 0) || b.every((v) => v === 0)) {
    return { ok: false, error: "Both vectors must be non-zero." };
  }
  let dot = 0; let na2 = 0; let nb2 = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] / maxAbs; const y = b[i] / maxAbs;
    dot += x * y; na2 += x * x; nb2 += y * y;
  }
  const denom = na2 + nb2 - dot;
  if (!Number.isFinite(denom) || denom <= 0) return { ok: false, error: "Degenerate Tanimoto denominator." };
  const tanimotoSim = Math.max(0, Math.min(1, dot / denom));
  const tanimotoDist = 1 - tanimotoSim;
  return finiteOk({
    ok: true, tanimotoSim, tanimotoDist, nDims: a.length,
    tableData: {
      columns: ["Tanimoto Metric", "Value", "Notes"],
      rows: [
        ["Tanimoto similarity", tanimotoSim.toFixed(4), "Extended Jaccard [0, 1]"],
        ["Tanimoto distance", tanimotoDist.toFixed(4), "1 - Tanimoto similarity"],
        ["Dimensions", String(a.length), "Scale-normalized computation"],
      ],
    },
  });
}
