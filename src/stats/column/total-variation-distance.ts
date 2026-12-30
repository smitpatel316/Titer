// Discrete Total Variation distance & overlap (Roadmap S2-350).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseWeights(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) return { ok: false, error: `${label}: enter at least 2 non-negative finite weights.` };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = Number(tok);
    if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${label}: invalid weight "${tok}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export function parseTotalVariationText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Distribution P on line 1, Q on line 2." };
  const p = parseWeights(lines[0], "P"); if (!p.ok) return p;
  const q = parseWeights(lines[1], "Q"); if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "P and Q must have equal bin count." };
  return { ok: true, distP: p.values, distQ: q.values };
}

export function computeTotalVariationDistance(input: { distP: number[]; distQ: number[] }): Result<{
  tvDistance: number; overlap: number; lInfGap: number; tableData: TableData;
}> {
  const { distP, distQ } = input ?? {};
  if (!Array.isArray(distP) || !Array.isArray(distQ) || distP.length < 2 || distP.length !== distQ.length || distP.some((v) => !Number.isFinite(v) || v < 0) || distQ.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of non-negative finite weights." };
  }
  const mp = distP.reduce((m, v) => Math.max(m, v), 0);
  const mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  if (mp <= 0 || mq <= 0) return { ok: false, error: "Both distributions must have positive total weight." };
  const sumP = distP.reduce((s, v) => s + v / mp, 0);
  const sumQ = distQ.reduce((s, v) => s + v / mq, 0);
  let sumAbs = 0, lInfGap = 0;
  for (let i = 0; i < distP.length; i++) {
    const gap = Math.abs(distP[i] / mp / sumP - distQ[i] / mq / sumQ);
    sumAbs += gap;
    if (gap > lInfGap) lInfGap = gap;
  }
  const tvDistance = Math.min(1, 0.5 * sumAbs);
  const overlap = Math.max(0, 1 - tvDistance);
  const tableData: TableData = {
    columns: ["Total Variation Metric", "Value", "Notes"],
    rows: [
      ["TV Distance (δ)", tvDistance.toFixed(4), `Bins=${distP.length}`],
      ["Overlap (1 - δ)", overlap.toFixed(4), "Shared probability mass"],
      ["Max Bin Gap (L∞)", lInfGap.toFixed(4), "max |p_i - q_i|"],
    ],
  };
  return finiteOk({ ok: true, tvDistance, overlap, lInfGap, tableData });
}
