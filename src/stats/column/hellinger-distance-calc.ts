// Discrete Hellinger distance & total-variation bounds (Roadmap S2-344).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseWeights(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 2) {
    return { ok: false, error: `${label}: enter at least 2 non-negative finite weights.` };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = Number(tokens[i]);
    if (!Number.isFinite(v) || v < 0) {
      return { ok: false, error: `${label}: weight "${tokens[i]}" must be finite and >= 0.` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

export function parseHellingerText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines: Distribution P on line 1, Q on line 2." };
  }
  const p = parseWeights(lines[0], "P");
  if (!p.ok) return p;
  const q = parseWeights(lines[1], "Q");
  if (!q.ok) return q;
  if (p.values.length !== q.values.length) {
    return { ok: false, error: "Distributions P and Q must have equal bin count." };
  }
  return { ok: true, distP: p.values, distQ: q.values };
}

export interface HellingerResult {
  bins: number;
  fidelity: number;
  hellinger: number;
  hellingerSq: number;
  tvLower: number;
  tvUpper: number;
  tableData: TableData;
}

export function computeHellingerDistance(input: {
  distP: number[];
  distQ: number[];
}): Result<HellingerResult> {
  const { distP, distQ } = input ?? {};
  if (
    !Array.isArray(distP) || !Array.isArray(distQ) ||
    distP.length < 2 || distP.length !== distQ.length ||
    distP.some((v) => !Number.isFinite(v) || v < 0) ||
    distQ.some((v) => !Number.isFinite(v) || v < 0)
  ) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of non-negative finite weights." };
  }
  const sumP = distP.reduce((s, v) => s + v, 0);
  const sumQ = distQ.reduce((s, v) => s + v, 0);
  if (sumP <= 0 || sumQ <= 0) {
    return { ok: false, error: "Both distributions must have strictly positive total weight." };
  }
  let fidelity = 0;
  for (let i = 0; i < distP.length; i++) {
    fidelity += Math.sqrt((distP[i] / sumP) * (distQ[i] / sumQ));
  }
  const bc = Math.min(1, Math.max(0, fidelity));
  const hellingerSq = Math.max(0, 1 - bc);
  const hellinger = Math.sqrt(hellingerSq);
  const tvLower = hellingerSq;
  const tvUpper = Math.min(1, Math.SQRT2 * hellinger);

  const tableData: TableData = {
    columns: ["Hellinger Metric", "Value", "Notes"],
    rows: [
      ["Bins / Fidelity (BC)", `${distP.length} / ${bc.toFixed(4)}`, "Σ√(p_i q_i)"],
      ["Hellinger (H / H²)", `${hellinger.toFixed(4)} / ${hellingerSq.toFixed(4)}`, "Range [0, 1]"],
      ["TV Distance Bounds", `[${tvLower.toFixed(4)}, ${tvUpper.toFixed(4)}]`, "H² ≤ TV ≤ √2·H"],
    ],
  };
  return finiteOk({ ok: true, bins: distP.length, fidelity: bc, hellinger, hellingerSq, tvLower, tvUpper, tableData });
}
