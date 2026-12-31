// Steinhaus (Motyka) quantitative similarity S = 2 sum min(x,y)/(sum x + sum y) (Roadmap S2-405).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSteinhausText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B abundances)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) && b.every((v) => v === 0)) return { ok: false, error: "Combined sum must be positive." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeSteinhausSim(input: { groupA: number[]; groupB: number[] }): Result<{
  similarity: number; dissimilarity: number; sumMin: number | null; tableData: TableData;
}> {
  const a = input?.groupA; const b = input?.groupB;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || a.length !== b.length) {
    return { ok: false, error: "Provide two equal-length abundance vectors (length >= 2)." };
  }
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  const scale = Math.max(a.reduce((m, v) => Math.max(m, v), 0), b.reduce((m, v) => Math.max(m, v), 0));
  if (scale <= 0) return { ok: false, error: "Combined sum must be positive." };
  const div = scale > 1e100 ? scale : 1;
  const as = a.map((v) => v / div); const bs = b.map((v) => v / div);
  const sumTotal = as.reduce((s, v) => s + v, 0) + bs.reduce((s, v) => s + v, 0);
  let sumMinScaled = 0; let sumMinRawAcc = 0;
  for (let i = 0; i < a.length; i++) { sumMinScaled += Math.min(as[i], bs[i]); sumMinRawAcc += Math.min(a[i], b[i]); }
  const similarity = (2 * sumMinScaled) / sumTotal;
  // Exported sumMin is the raw magnitude, not the scaled
  // intermediate; null only past the finite range.
  const sumMinRaw = sumMinRawAcc;
  const sumMin = Number.isFinite(sumMinRaw) ? sumMinRaw : null;
  const dissimilarity = 1 - similarity;
  return finiteOk({
    ok: true, similarity, dissimilarity, sumMin,
    tableData: {
      columns: ["Steinhaus Similarity", "Value", "Notes"],
      rows: [
        ["Similarity S", similarity.toFixed(4), "2*sum(min) / (sum A + sum B)"],
        ["Dissimilarity (1-S)", dissimilarity.toFixed(4), "Bray-Curtis equivalent"],
        ["Shared sum(min)", sumMin === null ? ">1.79e308" : sumMin.toFixed(3), `${a.length} taxa`],
      ],
    },
  });
}
