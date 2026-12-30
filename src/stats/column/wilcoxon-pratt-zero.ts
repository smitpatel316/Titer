// Pratt (1959) paired Wilcoxon signed-rank test retaining zero differences (Roadmap S2-307).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface PrattPair {
  x: number;
  y: number;
}

export function parsePrattPairsText(raw: string): Result<{ pairs: PrattPair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired observations (x, y)." };
  }
  const pairs: PrattPair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (x y).` };
    }
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ x, y });
  }
  return finiteOk({ ok: true, pairs });
}

export interface WilcoxonPrattResult {
  n: number;
  nZeros: number;
  tPlus: number;
  tMinus: number;
  expectedT: number;
  varianceT: number;
  zStat: number;
  pValue: number;
  tableData: TableData;
}

export function computeWilcoxonPrattZero(input: {
  pairs: PrattPair[];
}): Result<WilcoxonPrattResult> {
  const pairs = input?.pairs;
  if (!Array.isArray(pairs) || pairs.length < 5) {
    return { ok: false, error: "Provide at least 5 paired observations." };
  }
  const diffs: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return { ok: false, error: `Pair ${i + 1}: values must be finite numbers.` };
    }
    diffs.push(p.x - p.y);
  }
  const n = diffs.length;
  const nZeros = diffs.filter((d) => d === 0).length;
  if (nZeros === n) {
    return { ok: false, error: "All paired differences are zero; test statistic is degenerate." };
  }

  // Rank all n absolute differences (including zeros)
  const items = diffs
    .map((d) => ({ d, absD: Math.abs(d) }))
    .sort((a, b) => a.absD - b.absD);

  let tPlus = 0;
  let tMinus = 0;
  let tieCorr = 0;
  let idx = 0;
  while (idx < n) {
    let end = idx + 1;
    while (end < n && items[end].absD === items[idx].absD) end++;
    const midRank = (idx + 1 + end) / 2;
    const t = end - idx;
    if (items[idx].absD > 0 && t > 1) {
      tieCorr += (t * t * t - t) / 2;
    }
    for (let k = idx; k < end; k++) {
      if (items[k].d > 0) tPlus += midRank;
      else if (items[k].d < 0) tMinus += midRank;
    }
    idx = end;
  }

  const expectedT = (n * (n + 1) - nZeros * (nZeros + 1)) / 4;
  const varianceT = (n * (n + 1) * (2 * n + 1) - nZeros * (nZeros + 1) * (2 * nZeros + 1) - tieCorr) / 24;
  if (!Number.isFinite(varianceT) || varianceT <= 1e-12) {
    return { ok: false, error: "Pratt null variance is zero (degenerate ties)." };
  }
  const diffE = tPlus - expectedT;
  const cc = Math.abs(diffE) > 0.5 ? Math.sign(diffE) * 0.5 : 0;
  const zStat = (diffE - cc) / Math.sqrt(varianceT);
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));

  const tableData: TableData = {
    columns: ["Wilcoxon-Pratt Metric", "Value", "Note"],
    rows: [
      ["Pairs (n) / Zeros (n₀)", `${n} / ${nZeros}`, "Zeros retained in ranking"],
      ["T⁺ / T⁻", `${tPlus.toFixed(1)} / ${tMinus.toFixed(1)}`, `E[T⁺] = ${expectedT.toFixed(2)}`],
      ["z (continuity-corrected)", zStat.toFixed(4), `Var(T⁺) = ${varianceT.toFixed(2)}`],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, n, nZeros, tPlus, tMinus, expectedT, varianceT, zStat, pValue, tableData });
}
