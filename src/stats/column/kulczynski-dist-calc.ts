// Quantitative Kulczynski dissimilarity 1 - 0.5*(sum min/sum A + sum min/sum B) (Roadmap S2-417).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseKulczynskiDistText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must be non-zero." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeKulczynskiDist(input: { groupA: number[]; groupB: number[] }): Result<{
  kulczynskiDist: number; kulczynskiSim: number; nDims: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  const mxA = a.reduce((m, v) => Math.max(m, v), 0);
  const mxB = b.reduce((m, v) => Math.max(m, v), 0);
  if (mxA <= 0 || mxB <= 0) {
    return { ok: false, error: "Both vectors must be non-zero." };
  }
  let minByA = 0, minByB = 0, sumA = 0, sumB = 0;
  for (let i = 0; i < a.length; i++) {
    minByA += Math.min(a[i] / mxA, b[i] / mxA);
    minByB += Math.min(a[i] / mxB, b[i] / mxB);
    sumA += a[i] / mxA; sumB += b[i] / mxB;
  }
  const kulczynskiSim = Math.max(0, Math.min(1, 0.5 * (minByA / sumA + minByB / sumB)));
  const kulczynskiDist = 1 - kulczynskiSim;
  return finiteOk({
    ok: true, kulczynskiDist, kulczynskiSim, nDims: a.length,
    tableData: {
      columns: ["Kulczynski Metric", "Value", "Notes"],
      rows: [
        ["Kulczynski dissimilarity", kulczynskiDist.toFixed(4), "1 - 0.5*(min/A + min/B)"],
        ["Kulczynski similarity", kulczynskiSim.toFixed(4), "Mean proportional overlap"],
        ["Dimensions", String(a.length), "Scale-normalized computation"],
      ],
    },
  });
}
