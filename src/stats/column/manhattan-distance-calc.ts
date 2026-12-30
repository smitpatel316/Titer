// Manhattan L_1 distance, MAD & normalized L_1 (Roadmap S2-376).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseNums(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 finite numbers.` };
  const values: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v)) return { ok: false, error: `${label}: invalid number "${t}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export function parseManhattanText(raw: string): Result<{ vecA: number[]; vecB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: A on line 1, B on line 2." };
  const a = parseNums(lines[0], "A");
  if (!a.ok) return a;
  const b = parseNums(lines[1], "B");
  if (!b.ok) return b;
  if (a.values.length !== b.values.length) return { ok: false, error: "Vectors A and B must have equal length." };
  return { ok: true, vecA: a.values, vecB: b.values };
}

export function computeManhattanDistance(input: { vecA: number[]; vecB: number[] }): Result<{
  manhattan: number; mad: number; normalized: number; tableData: TableData;
}> {
  const { vecA, vecB } = input ?? {};
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length < 2 || vecA.length !== vecB.length ||
      vecA.some((v) => !Number.isFinite(v)) || vecB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of finite numbers." };
  }
  let manhattan = 0, normA = 0, normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    manhattan += Math.abs(vecA[i] - vecB[i]);
    normA += Math.abs(vecA[i]);
    normB += Math.abs(vecB[i]);
  }
  const mad = manhattan / vecA.length;
  // Normalized ratio from scaled sums: raw norms overflow to Infinity
  // while L1 stays finite, fabricating normalized=0.
  const scale = Math.max(normA, normB);
  let normalized = 0;
  if (scale > 0 && Number.isFinite(scale)) {
    let sDiff = 0, sNorm = 0;
    for (let i = 0; i < vecA.length; i++) {
      sDiff += Math.abs(vecA[i] / scale - vecB[i] / scale);
      sNorm += Math.abs(vecA[i]) / scale + Math.abs(vecB[i]) / scale;
    }
    normalized = sNorm > 0 ? Math.min(1, sDiff / sNorm) : 0;
  } else if (scale > 0) {
    // A norm overflowed: rescale by largest coordinate instead.
    let mx = 0;
    for (let i = 0; i < vecA.length; i++) mx = Math.max(mx, Math.abs(vecA[i]), Math.abs(vecB[i]));
    let sDiff = 0, sNorm = 0;
    for (let i = 0; i < vecA.length; i++) {
      sDiff += Math.abs(vecA[i] / mx - vecB[i] / mx);
      sNorm += Math.abs(vecA[i]) / mx + Math.abs(vecB[i]) / mx;
    }
    normalized = sNorm > 0 ? Math.min(1, sDiff / sNorm) : 0;
  }
  return finiteOk({ ok: true, manhattan, mad, normalized, tableData: {
    columns: ["Manhattan L_1 Metric", "Value", "Notes"],
    rows: [
      ["Manhattan L_1", manhattan.toFixed(4), `Dims=${vecA.length}`],
      ["Mean Abs Diff (L_1 / n)", mad.toFixed(4), "Per-coordinate"],
      ["Normalized L_1", normalized.toFixed(4), "L_1 / (||a||_1 + ||b||_1)"],
    ],
  }});
}
