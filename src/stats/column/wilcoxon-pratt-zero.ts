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
  exactP: boolean;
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
  const nonzeroRanks: number[] = [];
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
      if (items[k].d !== 0) nonzeroRanks.push(midRank);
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
  // Exact conditional p (signs random given the observed ranks) whenever
  // feasible: the normal approximation flips alpha on small effective n
  // (demo data: approx p=0.039 vs exact 0.0625; one nonzero pair among
  // zeros: approx p~0.42 vs exact 1). Midranks are multiples of 0.5, so
  // scale by 2 and enumerate (m<=20) or DP over subset sums (m<=34).
  let pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));
  let exactP = false;
  const m = nonzeroRanks.length;
  const scaled = nonzeroRanks.map((r) => Math.round(r * 2));
  const sumScaled = scaled.reduce((s, v) => s + v, 0);
  const devScaled = Math.abs(Math.round(tPlus * 2) - sumScaled / 2);
  if (m <= 20) {
    let extreme = 0;
    const total = 2 ** m;
    for (let mask = 0; mask < total; mask++) {
      let s = 0;
      for (let i = 0; i < m; i++) if (mask & (1 << i)) s += scaled[i];
      if (Math.abs(s - sumScaled / 2) >= devScaled - 1e-9) extreme++;
    }
    pValue = extreme / total;
    exactP = true;
  } else if (m <= 34 && sumScaled <= 250000) {
    let counts = new Array<number>(sumScaled + 1).fill(0);
    counts[0] = 1;
    let reached = 0;
    for (const r of scaled) {
      const next = counts.slice();
      for (let s = 0; s <= reached; s++) {
        if (counts[s] > 0) next[s + r] += counts[s];
      }
      counts = next;
      reached += r;
    }
    let extreme = 0;
    for (let s = 0; s <= sumScaled; s++) {
      if (Math.abs(s - sumScaled / 2) >= devScaled - 1e-9) extreme += counts[s];
    }
    pValue = extreme / 2 ** m;
    exactP = true;
  }

  const tableData: TableData = {
    columns: ["Wilcoxon-Pratt Metric", "Value", "Note"],
    rows: [
      ["Pairs (n) / Zeros (n₀)", `${n} / ${nZeros}`, "Zeros retained in ranking"],
      ["T⁺ / T⁻", `${tPlus.toFixed(1)} / ${tMinus.toFixed(1)}`, `E[T⁺] = ${expectedT.toFixed(2)}`],
      ["z (continuity-corrected)", zStat.toFixed(4), `Var(T⁺) = ${varianceT.toFixed(2)}`],
      [`Two-sided p-value (${exactP ? "exact" : "normal approx."})`, pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, n, nZeros, tPlus, tMinus, expectedT, varianceT, zStat, pValue, exactP, tableData });
}
