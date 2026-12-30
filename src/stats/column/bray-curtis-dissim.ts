// Bray-Curtis quantitative dissimilarity sum(|a-b|) / sum(a+b) (Roadmap S2-419).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBrayCurtisText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) && b.every((v) => v === 0)) return { ok: false, error: "At least one vector must be non-zero." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeBrayCurtis(input: { groupA: number[]; groupB: number[] }): Result<{
  brayCurtisDist: number; brayCurtisSim: number; nDims: number; tableData: TableData;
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
  if (maxAbs <= 0) return { ok: false, error: "At least one vector must be non-zero." };
  let sumDiff = 0; let sumTotal = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] / maxAbs; const y = b[i] / maxAbs;
    sumDiff += Math.abs(x - y); sumTotal += x + y;
  }
  const brayCurtisDist = Math.max(0, Math.min(1, sumDiff / sumTotal));
  const brayCurtisSim = 1 - brayCurtisDist;
  return finiteOk({
    ok: true, brayCurtisDist, brayCurtisSim, nDims: a.length,
    tableData: {
      columns: ["Bray-Curtis Metric", "Value", "Notes"],
      rows: [
        ["Bray-Curtis dissimilarity", brayCurtisDist.toFixed(4), "sum|a-b| / sum(a+b)"],
        ["Bray-Curtis similarity", brayCurtisSim.toFixed(4), "1 - dissimilarity"],
        ["Dimensions", String(a.length), "Scale-normalized computation"],
      ],
    },
  });
}
