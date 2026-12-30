// Czekanowski quantitative similarity and L1 normalized distance (Roadmap S2-410).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCzekanowskiText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must be non-zero." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeCzekanowskiSim(input: { groupA: number[]; groupB: number[] }): Result<{
  czekanowskiSim: number; czekanowskiDist: number; nDims: number; tableData: TableData;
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
  let sumMin = 0; let sumTotal = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] / maxAbs; const y = b[i] / maxAbs;
    sumMin += Math.min(x, y); sumTotal += x + y;
  }
  if (!Number.isFinite(sumTotal) || sumTotal <= 0) return { ok: false, error: "Degenerate Czekanowski denominator." };
  const czekanowskiSim = Math.max(0, Math.min(1, (2 * sumMin) / sumTotal));
  const czekanowskiDist = 1 - czekanowskiSim;
  return finiteOk({
    ok: true, czekanowskiSim, czekanowskiDist, nDims: a.length,
    tableData: {
      columns: ["Czekanowski Metric", "Value", "Notes"],
      rows: [
        ["Czekanowski similarity", czekanowskiSim.toFixed(4), "2*sum(min) / (sum(A)+sum(B))"],
        ["L1 normalized distance", czekanowskiDist.toFixed(4), "1 - Czekanowski similarity"],
        ["Dimensions", String(a.length), "Scale-normalized computation"],
      ],
    },
  });
}
