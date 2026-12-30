// Pearson, Neyman chi-square & triangular divergence (Roadmap S2-354).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
function parsePos(raw: string, label: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: `${label}: enter at least 2 positive finite weights.` };
  const values: number[] = [];
  for (const t of toks) { const v = Number(t); if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${label}: invalid weight "${t}".` }; values.push(v); }
  return { ok: true, values };
}
export function parseChiSqDivText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: P on line 1, Q on line 2." };
  const p = parsePos(lines[0], "P"); if (!p.ok) return p;
  const q = parsePos(lines[1], "Q"); if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal length." };
  return { ok: true, distP: p.values, distQ: q.values };
}
export function computeChiSquareDivergence(input: { distP: number[]; distQ: number[] }): Result<{
  pearsonChi2: number; neymanChi2: number; triangularDelta: number; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length || distP.some((v) => !Number.isFinite(v) || v <= 0) || distQ.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of strictly positive finite weights." };
  }
  const mp = distP.reduce((m, v) => Math.max(m, v), 0), mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  const sp = distP.reduce((s, v) => s + v / mp, 0), sq = distQ.reduce((s, v) => s + v / mq, 0);
  let pearsonChi2 = 0, neymanChi2 = 0, triangularDelta = 0;
  for (let i = 0; i < distP.length; i++) {
    const p = distP[i] / mp / sp, q = distQ[i] / mq / sq, d2 = (p - q) * (p - q);
    pearsonChi2 += d2 / q; neymanChi2 += d2 / p; triangularDelta += d2 / (p + q);
  }
  const tableData: TableData = {
    columns: ["Chi-Square Divergence", "Value", "Notes"],
    rows: [
      ["Pearson χ²(P||Q)", pearsonChi2.toFixed(4), `Bins=${distP.length}`],
      ["Neyman χ²(Q||P)", neymanChi2.toFixed(4), "Reverse divergence"],
      ["Triangular Δ", triangularDelta.toFixed(4), "Symmetric, [0, 2]"],
    ],
  };
  return finiteOk({ ok: true, pearsonChi2, neymanChi2, triangularDelta, tableData });
}
