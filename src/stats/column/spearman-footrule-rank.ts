// Spearman footrule rank-order discrepancy test (Diaconis-Graham 1977) (Roadmap S2-319).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseFootrulePairsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired rows: x y." };
  }
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 numbers (x y).` };
    }
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return { ok: false, error: `Row ${i + 1}: invalid finite number.` };
    }
    x.push(a);
    y.push(b);
  }
  return finiteOk({ ok: true, x, y });
}

function midRanks(vals: number[]): number[] {
  const n = vals.length;
  const order = vals.map((v, idx) => ({ v, idx })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let end = i + 1;
    while (end < n && order[end].v === order[i].v) end++;
    const r = (i + 1 + end) / 2;
    for (let k = i; k < end; k++) ranks[order[k].idx] = r;
    i = end;
  }
  return ranks;
}

export interface FootruleResult {
  n: number;
  footrule: number;
  maxFootrule: number;
  normalizedSim: number;
  expectedF: number;
  varianceF: number;
  zScore: number;
  pValue: number;
  tableData: TableData;
}

export function computeSpearmanFootrule(input: {
  x: number[];
  y: number[];
}): Result<FootruleResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 5 || x.length !== y.length) {
    return { ok: false, error: "Provide two equal-length arrays with at least 5 finite pairs." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = x.length;
  const rx = midRanks(x);
  const ry = midRanks(y);
  let footrule = 0;
  for (let i = 0; i < n; i++) footrule += Math.abs(rx[i] - ry[i]);

  const maxFootrule = Math.floor((n * n) / 2);
  const normalizedSim = 1 - footrule / maxFootrule;
  const expectedF = (n * n - 1) / 3;
  const varianceF = ((n + 1) * (2 * n * n + 7)) / 45;
  const zScore = (footrule - expectedF) / Math.sqrt(varianceF);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zScore)))));

  const tableData: TableData = {
    columns: ["Spearman Footrule Metric", "Value", "Note"],
    rows: [
      ["Pairs (n) / F / F_max", `${n} / ${footrule.toFixed(1)} / ${maxFootrule}`, "Diaconis-Graham L1 rank metric"],
      ["Similarity (1 - F/F_max)", normalizedSim.toFixed(4), "1 = identical order"],
      ["E[F] / z-score", `${expectedF.toFixed(2)} / ${zScore.toFixed(4)}`, "Negative z = concordant"],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject randomness (α=0.05)" : "Consistent with random"],
    ],
  };

  return finiteOk({ ok: true, n, footrule, maxFootrule, normalizedSim, expectedF, varianceF, zScore, pValue, tableData });
}
