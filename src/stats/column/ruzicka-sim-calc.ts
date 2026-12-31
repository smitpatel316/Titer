// Ruzicka (1958) quantitative Jaccard similarity sum min / sum max (Roadmap S2-408).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRuzickaText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B values)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) && b.every((v) => v === 0)) return { ok: false, error: "Combined sum must be positive." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeRuzickaSim(input: { groupA: number[]; groupB: number[] }): Result<{
  similarity: number; dissimilarity: number; sumMin: number; sumMax: number; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  const scale = Math.max(a.reduce((m, v) => Math.max(m, v), 0), b.reduce((m, v) => Math.max(m, v), 0));
  const div = scale > 1e100 ? scale : 1;
  let sumMin = 0; let sumMax = 0;
  for (let i = 0; i < a.length; i++) { sumMin += Math.min(a[i] / div, b[i] / div); sumMax += Math.max(a[i] / div, b[i] / div); }
  if (sumMax <= 0) return { ok: false, error: "sum(max) must be positive." };
  const similarity = sumMin / sumMax;
  const dissimilarity = 1 - similarity;
  return finiteOk({
    ok: true, similarity, dissimilarity, sumMin, sumMax,
    tableData: {
      columns: ["Ruzicka Similarity", "Value", "Notes"],
      rows: [
        ["Ruzicka S", similarity.toFixed(4), "sum min / sum max"],
        ["Dissimilarity (1-S)", dissimilarity.toFixed(4), "Ruzicka (1958)"],
        ["sumMin / sumMax", `${sumMin.toFixed(2)} / ${sumMax.toFixed(2)}`, div > 1 ? `${a.length} taxa (scaled by max)` : `${a.length} taxa`],
      ],
    },
  });
}
