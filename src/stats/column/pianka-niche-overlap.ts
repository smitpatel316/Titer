// Pianka (1973) symmetric niche overlap O_{jk} (Roadmap S2-402).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePiankaText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B abundances)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must have positive sum." };
  return { ok: true, groupA: a, groupB: b };
}

export function computePiankaOverlap(input: { groupA: number[]; groupB: number[] }): Result<{
  overlapOjk: number; nBins: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length abundance vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  const scaleA = a.reduce((m, v) => Math.max(m, v), 0); const scaleB = b.reduce((m, v) => Math.max(m, v), 0);
  if (scaleA <= 0 || scaleB <= 0) return { ok: false, error: "Both vectors must have positive sum." };
  const as = a.map((v) => v / scaleA); const bs = b.map((v) => v / scaleB);
  const sumA = as.reduce((s, v) => s + v, 0); const sumB = bs.reduce((s, v) => s + v, 0);
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < a.length; i++) {
    const pa = as[i] / sumA; const pb = bs[i] / sumB;
    num += pa * pb; da += pa * pa; db += pb * pb;
  }
  const overlapOjk = num / Math.sqrt(da * db);
  return finiteOk({
    ok: true, overlapOjk, nBins: a.length,
    tableData: {
      columns: ["Pianka Niche Overlap", "Value", "Notes"],
      rows: [
        ["O_{jk}", overlapOjk.toFixed(4), "Cosine of proportion vectors"],
        ["Resource bins", String(a.length), "0=disjoint, 1=identical"],
        ["Interpretation", overlapOjk >= 0.7 ? "High overlap" : overlapOjk >= 0.3 ? "Moderate" : "Low overlap", "Pianka (1973)"],
      ],
    },
  });
}
