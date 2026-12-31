// Renkonen (1938) percentage similarity P = 100 * sum min(p_ij, p_ik) (Roadmap S2-404).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRenkonenText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines (group A then group B abundances)." };
  const a = lines[0].split(/[\s,;]+/).filter(Boolean).map(Number);
  const b = lines[1].split(/[\s,;]+/).filter(Boolean).map(Number);
  if (a.length < 2 || a.length !== b.length) return { ok: false, error: "Both lines must have equal length >= 2." };
  if ([...a, ...b].some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: "All values must be finite and >= 0." };
  if (a.every((v) => v === 0) || b.every((v) => v === 0)) return { ok: false, error: "Both vectors must have positive sum." };
  return { ok: true, groupA: a, groupB: b };
}

export function computeRenkonenSim(input: { groupA: number[]; groupB: number[] }): Result<{
  percentSim: number; nBins: number; tableData: TableData;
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
  let minSum = 0;
  for (let i = 0; i < a.length; i++) minSum += Math.min(as[i] / sumA, bs[i] / sumB);
  const percentSim = Math.max(0, Math.min(100, minSum * 100));
  return finiteOk({
    ok: true, percentSim, nBins: a.length,
    tableData: {
      columns: ["Renkonen Similarity", "Value", "Notes"],
      rows: [
        ["Percent similarity P", `${percentSim.toFixed(2)}%`, "100 * sum min(p_ij, p_ik)"],
        ["Dissimilarity (100-P)", `${(100 - percentSim).toFixed(2)}%`, "Bray-Curtis on proportions"],
        ["Taxa / bins", String(a.length), "Renkonen (1938)"],
      ],
    },
  });
}
