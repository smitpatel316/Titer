// Quantitative and binary Sorensen-Dice overlap (Roadmap S2-370).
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
  if (values.reduce((s, v) => s + v, 0) <= 0) return { ok: false, error: `${label}: sum must be > 0.` };
  return { ok: true, values };
}

export function parseSorensenDiceText(raw: string): Result<{ sampleA: number[]; sampleB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Sample A on line 1, Sample B on line 2." };
  const a = parseNonNeg(lines[0], "Sample A");
  if (!a.ok) return a;
  const b = parseNonNeg(lines[1], "Sample B");
  if (!b.ok) return b;
  if (a.values.length !== b.values.length) return { ok: false, error: "Samples A and B must have equal length." };
  return { ok: true, sampleA: a.values, sampleB: b.values };
}

export function computeSorensenDiceOverlap(input: { sampleA: number[]; sampleB: number[] }): Result<{
  quantDice: number; binaryDice: number; sharedFeatures: number; tableData: TableData;
}> {
  const { sampleA, sampleB } = input ?? {};
  if (!Array.isArray(sampleA) || !Array.isArray(sampleB) || sampleA.length < 2 || sampleA.length !== sampleB.length ||
      sampleA.some((v) => !Number.isFinite(v) || v < 0) || sampleB.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of non-negative finite values." };
  }
  const scale = sampleB.reduce((m, v) => Math.max(m, v), sampleA.reduce((m, v) => Math.max(m, v), -Infinity));
  if (scale <= 0) return { ok: false, error: "Both sample totals must be > 0." };
  const sumA = sampleA.reduce((s, v) => s + v / scale, 0);
  const sumB = sampleB.reduce((s, v) => s + v / scale, 0);
  if (sumA <= 0 || sumB <= 0) return { ok: false, error: "Both sample totals must be > 0." };
  let sumMin = 0; let presentA = 0; let presentB = 0; let sharedFeatures = 0;
  for (let i = 0; i < sampleA.length; i++) {
    sumMin += Math.min(sampleA[i], sampleB[i]) / scale;
    if (sampleA[i] > 0) presentA++;
    if (sampleB[i] > 0) presentB++;
    if (sampleA[i] > 0 && sampleB[i] > 0) sharedFeatures++;
  }
  const quantDice = Math.min(1, Math.max(0, (2 * sumMin) / (sumA + sumB)));
  const binaryDice = Math.min(1, Math.max(0, (2 * sharedFeatures) / (presentA + presentB)));
  return finiteOk({ ok: true, quantDice, binaryDice, sharedFeatures, tableData: {
    columns: ["Sorensen-Dice Metric", "Value", "Notes"],
    rows: [
      ["Quantitative Dice", quantDice.toFixed(4), "2·Σmin/(Σa+Σb)"],
      ["Binary Dice (Presence)", binaryDice.toFixed(4), `Shared=${sharedFeatures}/(${presentA}+${presentB})`],
    ],
  }});
}
