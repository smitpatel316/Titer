// Orloci (1967) chord distance between two community vectors (Roadmap S2-407).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseChordText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must be non-zero." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeChordDistance(input: { groupA: number[]; groupB: number[] }): Result<{
  chordDist: number; cosineSim: number; nDims: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  const scaleA = a.reduce((m, v) => Math.max(m, v), 0); const scaleB = b.reduce((m, v) => Math.max(m, v), 0);
  if (scaleA <= 0 || scaleB <= 0) return { ok: false, error: "Both vectors must be non-zero." };
  const as = a.map((v) => v / scaleA); const bs = b.map((v) => v / scaleB);
  const normA = as.reduce((h, v) => Math.hypot(h, v), 0); const normB = bs.reduce((h, v) => Math.hypot(h, v), 0);
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += (as[i] / normA) * (bs[i] / normB);
  const cosineSim = Math.max(0, Math.min(1, dot));
  const chordDist = Math.sqrt(Math.max(0, 2 * (1 - cosineSim)));
  return finiteOk({
    ok: true, chordDist, cosineSim, nDims: a.length,
    tableData: {
      columns: ["Chord Distance Metric", "Value", "Notes"],
      rows: [
        ["Chord distance", chordDist.toFixed(4), "Range [0, sqrt(2)]"],
        ["Cosine similarity", cosineSim.toFixed(4), "L2-normalized dot product"],
        ["Dimensions", String(a.length), "Orloci (1967)"],
      ],
    },
  });
}
