// Symmetric Jensen–Shannon divergence & metric (Roadmap S2-347).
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

export function parseJensenShannonText(raw: string): Result<{ distP: number[]; distQ: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Distribution P on line 1, Q on line 2." };
  const p = parseWeights(lines[0], "P");
  if (!p.ok) return p;
  const q = parseWeights(lines[1], "Q");
  if (!q.ok) return q;
  if (p.values.length !== q.values.length) return { ok: false, error: "Distributions P and Q must have equal length." };
  return { ok: true, distP: p.values, distQ: q.values };
}

export interface JensenShannonResult {
  bins: number;
  jsdBits: number;
  jsdNats: number;
  jsDistance: number;
  tableData: TableData;
}

export function computeJensenShannonDivergence(input: { distP: number[]; distQ: number[] }): Result<JensenShannonResult> {
  const { distP, distQ } = input ?? {};
  if (
    !Array.isArray(distP) || !Array.isArray(distQ) ||
    distP.length < 2 || distP.length !== distQ.length ||
    distP.some((v) => !Number.isFinite(v) || v < 0) ||
    distQ.some((v) => !Number.isFinite(v) || v < 0)
  ) {
    return { ok: false, error: "Provide two equal-length arrays (>=2) of non-negative finite weights." };
  }
  const mp = distP.reduce((m, v) => Math.max(m, v), 0);
  const mq = distQ.reduce((m, v) => Math.max(m, v), 0);
  if (mp <= 0 || mq <= 0) return { ok: false, error: "Both distributions must have positive total weight." };
  const sumP = distP.reduce((s, v) => s + v / mp, 0);
  const sumQ = distQ.reduce((s, v) => s + v / mq, 0);
  let jsdBits = 0;
  for (let i = 0; i < distP.length; i++) {
    const p = distP[i] / mp / sumP;
    const q = distQ[i] / mq / sumQ;
    const m = 0.5 * (p + q);
    if (p > 0) jsdBits += 0.5 * p * Math.log2(p / m);
    if (q > 0) jsdBits += 0.5 * q * Math.log2(q / m);
  }
  jsdBits = Math.min(1, Math.max(0, jsdBits));
  const jsdNats = jsdBits * Math.LN2;
  const jsDistance = Math.sqrt(jsdBits);
  const tableData: TableData = {
    columns: ["Jensen-Shannon Metric", "Value", "Notes"],
    rows: [
      ["JSD (bits)", jsdBits.toFixed(4), `Bins=${distP.length}, range [0, 1]`],
      ["JSD (nats)", jsdNats.toFixed(4), "Base-e scaling"],
      ["JS Distance (√JSD)", jsDistance.toFixed(4), "Symmetric metric"],
    ],
  };
  return finiteOk({ ok: true, bins: distP.length, jsdBits, jsdNats, jsDistance, tableData });
}
