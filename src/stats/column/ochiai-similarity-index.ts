// Ochiai incidence similarity, Szymkiewicz-Simpson overlap & Jaccard (Roadmap S2-373).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseNonNeg(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 non-negative finite values.` };
  const values: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${label}: invalid value "${t}".` };
    values.push(v);
  }
  if (!values.some((v) => v > 0)) return { ok: false, error: `${label}: at least one entry must be > 0.` };
  return { ok: true, values };
}

export function parseOchiaiText(raw: string): Result<{ sampleA: number[]; sampleB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Sample A on line 1, Sample B on line 2." };
  const a = parseNonNeg(lines[0], "Sample A");
  if (!a.ok) return a;
  const b = parseNonNeg(lines[1], "Sample B");
  if (!b.ok) return b;
  if (a.values.length !== b.values.length) return { ok: false, error: "Samples A and B must have equal length." };
  return { ok: true, sampleA: a.values, sampleB: b.values };
}

export function computeOchiaiSimilarity(input: { sampleA: number[]; sampleB: number[] }): Result<{
  ochiai: number; overlapCoeff: number; jaccard: number; shared: number; tableData: TableData;
}> {
  const { sampleA, sampleB } = input ?? {};
  if (!Array.isArray(sampleA) || !Array.isArray(sampleB) || sampleA.length < 2 || sampleA.length !== sampleB.length ||
      sampleA.some((v) => !Number.isFinite(v) || v < 0) || sampleB.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of non-negative finite values." };
  }
  let presA = 0, presB = 0, shared = 0;
  for (let i = 0; i < sampleA.length; i++) {
    const a = sampleA[i] > 0, b = sampleB[i] > 0;
    if (a) presA++;
    if (b) presB++;
    if (a && b) shared++;
  }
  if (presA === 0 || presB === 0) return { ok: false, error: "Each sample must have at least one positive feature." };
  const ochiai = shared / Math.sqrt(presA * presB);
  const overlapCoeff = shared / Math.min(presA, presB);
  const jaccard = shared / (presA + presB - shared);
  return finiteOk({ ok: true, ochiai, overlapCoeff, jaccard, shared, tableData: {
    columns: ["Ochiai Similarity Metric", "Value", "Notes"],
    rows: [
      ["Ochiai c / sqrt(a·b)", ochiai.toFixed(4), `Shared=${shared}`],
      ["Overlap c / min(a, b)", overlapCoeff.toFixed(4), `|A|=${presA}, |B|=${presB}`],
      ["Binary Jaccard", jaccard.toFixed(4), "c / (a+b-c)"],
    ],
  }});
}
