// Scale-safe cosine similarity & angular distance (Roadmap S2-368).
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

export function parseCosineText(raw: string): Result<{ vecA: number[]; vecB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: A on line 1, B on line 2." };
  const a = parseNums(lines[0], "A");
  if (!a.ok) return a;
  const b = parseNums(lines[1], "B");
  if (!b.ok) return b;
  if (a.values.length !== b.values.length) return { ok: false, error: "Vectors A and B must have equal length." };
  return { ok: true, vecA: a.values, vecB: b.values };
}

export function computeCosineSimilarity(input: { vecA: number[]; vecB: number[] }): Result<{
  cosineSim: number; cosineDist: number; angularDist: number; tableData: TableData;
}> {
  const { vecA, vecB } = input ?? {};
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length < 2 || vecA.length !== vecB.length ||
      vecA.some((v) => !Number.isFinite(v)) || vecB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of finite numbers." };
  }
  let maxA = 0, maxB = 0;
  for (let i = 0; i < vecA.length; i++) {
    if (Math.abs(vecA[i]) > maxA) maxA = Math.abs(vecA[i]);
    if (Math.abs(vecB[i]) > maxB) maxB = Math.abs(vecB[i]);
  }
  if (maxA === 0 || maxB === 0) return { ok: false, error: "Both vectors must have non-zero norm." };
  let dot = 0, nA2 = 0, nB2 = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i] / maxA; const b = vecB[i] / maxB;
    dot += a * b; nA2 += a * a; nB2 += b * b;
  }
  const rawCos = dot / (Math.sqrt(nA2) * Math.sqrt(nB2));
  const cosineSim = Math.min(1, Math.max(-1, rawCos));
  const cosineDist = 1 - cosineSim;
  const angularDist = Math.acos(cosineSim) / Math.PI;
  return finiteOk({ ok: true, cosineSim, cosineDist, angularDist, tableData: {
    columns: ["Cosine Similarity Metric", "Value", "Notes"],
    rows: [
      ["Cosine Similarity", cosineSim.toFixed(4), `Dims=${vecA.length}`],
      ["Cosine Distance (1 - cos)", cosineDist.toFixed(4), "Range [0, 2]"],
      ["Angular Distance (θ / π)", angularDist.toFixed(4), "Range [0, 1]"],
    ],
  }});
}
