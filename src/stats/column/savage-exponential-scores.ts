// Savage Two-Sample Exponential-Scores Test (Roadmap S2-271).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTwoSampleListsText(raw: string): Result<{ a: number[]; b: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide 2 lines (one sample per line)." };
  if (lines.length > 2) return { ok: false, error: `Provide exactly 2 lines (one sample per line); got ${lines.length} — extra lines would be silently dropped.` };
  const bad = /^(nan|inf(inity)?)$/i;
  const parseLine = (line: string, name: string): Result<{ vals: number[] }> => {
    const clean = line.includes(":") ? line.split(":").slice(1).join(":") : line;
    const toks = clean.split(/[,\t;\s]+/).filter(Boolean);
    if (toks.length < 3) return { ok: false, error: `${name} needs at least 3 numeric values.` };
    if (toks.some((t) => bad.test(t))) return { ok: false, error: `${name} contains NaN/Infinity.` };
    const vals = toks.map(Number);
    if (vals.some((v) => !Number.isFinite(v))) return { ok: false, error: `${name} has non-numeric values.` };
    return finiteOk({ ok: true, vals });
  };
  const pa = parseLine(lines[0], "Sample A");
  if (!pa.ok) return pa;
  const pb = parseLine(lines[1], "Sample B");
  if (!pb.ok) return pb;
  return finiteOk({ ok: true, a: pa.vals, b: pb.vals });
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

export interface SavageResult {
  nA: number;
  nB: number;
  scoreSumA: number;
  expectedA: number;
  varA: number;
  zStat: number;
  pValue: number;
  tableData: TableData;
}

export function computeSavageExponentialScores(input: { a: number[]; b: number[] }): Result<SavageResult> {
  const { a, b } = input ?? {};
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 3 || b.length < 3) {
    return { ok: false, error: "Provide two samples each with length >= 3." };
  }
  if (a.some((v) => !Number.isFinite(v)) || b.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All sample values must be finite." };
  }
  const nA = a.length;
  const nB = b.length;
  const nTotal = nA + nB;

  // Savage exponential scores a_i = sum_{j=1}^i 1 / (N - j + 1)
  const rawScores = new Array<number>(nTotal);
  let cum = 0;
  for (let i = 0; i < nTotal; i++) {
    cum += 1 / (nTotal - i);
    rawScores[i] = cum;
  }

  const pooled = [
    ...a.map((v) => ({ v, isA: true })),
    ...b.map((v) => ({ v, isA: false })),
  ].sort((x, y) => x.v - y.v);

  // Average scores across ties
  const tiedScores = new Array<number>(nTotal);
  let i = 0;
  while (i < nTotal) {
    let j = i;
    while (j + 1 < nTotal && pooled[j + 1].v === pooled[i].v) j++;
    let sum = 0;
    for (let k = i; k <= j; k++) sum += rawScores[k];
    const avg = sum / (j - i + 1);
    for (let k = i; k <= j; k++) tiedScores[k] = avg;
    i = j + 1;
  }

  let scoreSumA = 0;
  for (let k = 0; k < nTotal; k++) {
    if (pooled[k].isA) scoreSumA += tiedScores[k];
  }
  const meanScore = tiedScores.reduce((s, v) => s + v, 0) / nTotal;
  const expectedA = nA * meanScore;
  const ssScore = tiedScores.reduce((s, v) => s + (v - meanScore) * (v - meanScore), 0);
  const varA = (nA * nB * ssScore) / (nTotal * (nTotal - 1));
  if (varA <= 1e-18) return { ok: false, error: "Zero score variance (all values tied)." };
  const zStat = (scoreSumA - expectedA) / Math.sqrt(varA);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));

  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Sample sizes (nA, nB)", `${nA}, ${nB}`],
      ["Savage score sum (A)", scoreSumA.toFixed(4)],
      ["Expected null sum", expectedA.toFixed(4)],
      ["Standardized Z", zStat.toFixed(3)],
      ["Two-sided p-value", pValue.toFixed(4)],
    ],
  };

  return finiteOk({ ok: true, nA, nB, scoreSumA, expectedA, varA, zStat, pValue, tableData });
}
