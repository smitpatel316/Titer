// Exact Paired Nonparametric Suite: Binomial Sign, Exact DP Wilcoxon Signed-Rank & Walsh-Average Hodges-Lehmann CI (Roadmap S2-172).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-0.5 * z * z);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return z >= 0 ? 1 - p : p;
}

function normInv(p: number): number {
  const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (pc < pLow) {
    const q = Math.sqrt(-2 * Math.log(pc));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (pc > 1 - pLow) {
    const q = Math.sqrt(-2 * Math.log(1 - pc));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = pc - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Exact DP distribution of Wilcoxon signed-rank W+ for untied n <= 20. */
function wilcoxonExactCdfTable(n: number): number[] {
  const maxSum = (n * (n + 1)) / 2;
  let dp = new Float64Array(maxSum + 1);
  dp[0] = 1;
  for (let i = 1; i <= n; i++) {
    const next = new Float64Array(maxSum + 1);
    for (let s = 0; s <= maxSum; s++) {
      if (dp[s] === 0) continue;
      next[s] += dp[s];
      if (s + i <= maxSum) next[s + i] += dp[s];
    }
    dp = next;
  }
  const total = Math.pow(2, n);
  const cdf: number[] = new Array(maxSum + 1);
  let cum = 0;
  for (let s = 0; s <= maxSum; s++) {
    cum += dp[s];
    cdf[s] = cum / total;
  }
  return cdf;
}

function exactBinomTwoSidedP(k: number, n: number): number {
  const m = Math.min(k, n - k);
  // Log-space recurrence: raw binom coefficients / 2^n overflow for n > ~1024.
  let logPmf = -n * Math.LN2;
  let tail = Math.exp(logPmf);
  for (let j = 1; j <= m; j++) {
    logPmf += Math.log(n - j + 1) - Math.log(j);
    tail += Math.exp(logPmf);
  }
  return Math.min(1, 2 * tail);
}

export interface PairedRow {
  pre: number;
  post: number;
}

export function parsePairedValuesText(text: string): Result<{ pairs: PairedRow[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pairs: PairedRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1}: expected 2 columns (pre, post).` };
    if (i === 0 && parseStrictFinite(parts[0]) === null && parseStrictFinite(parts[1]) === null) continue;
    const pre = parseStrictFinite(parts[0]);
    const post = parseStrictFinite(parts[1]);
    if (pre === null || post === null) return { ok: false, error: `Row ${i + 1}: pre and post must be finite numbers.` };
    pairs.push({ pre, post });
  }
  if (pairs.length < 3) return { ok: false, error: "Need at least 3 paired observations." };
  return { ok: true, pairs };
}

export interface ExactPairedResult {
  nPairs: number;
  nNonZero: number;
  nPos: number;
  nNeg: number;
  signPValue: number;
  wPlus: number;
  wMinus: number;
  wStat: number;
  hasTies: boolean;
  wilcoxonPValue: number;
  method: "exact-dp" | "normal-approx";
  pseudomedian: number;
  ciLo: number;
  ciHi: number;
  tableData: TableData;
}

export function computeExactPairedNonparam(input: { pairs: PairedRow[]; alpha?: number }): Result<ExactPairedResult> {
  const { pairs, alpha = 0.05 } = input ?? {};
  if (!Array.isArray(pairs) || pairs.length < 3) return { ok: false, error: "Need at least 3 pairs." };
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return { ok: false, error: "alpha must be in (0, 0.5)." };
  for (const p of pairs) {
    if (!Number.isFinite(p.pre) || !Number.isFinite(p.post)) return { ok: false, error: "All pre and post values must be finite." };
  }

  const diffs = pairs.map((p) => p.post - p.pre);
  const nonZero = diffs.filter((d) => d !== 0);
  if (nonZero.length === 0) return { ok: false, error: "All paired differences are zero." };
  const nPos = nonZero.filter((d) => d > 0).length;
  const nNeg = nonZero.length - nPos;
  const nNonZero = nonZero.length;
  const signPValue = exactBinomTwoSidedP(nPos, nNonZero);

  // Mid-ranks of |d_i|
  const absItems = nonZero.map((d) => ({ d, abs: Math.abs(d) })).sort((a, b) => a.abs - b.abs);
  let wPlus = 0;
  let wMinus = 0;
  let tieCorr = 0;
  let hasTies = false;
  let i = 0;
  while (i < nNonZero) {
    let j = i;
    while (j + 1 < nNonZero && absItems[j + 1].abs === absItems[i].abs) j++;
    const avgRank = 0.5 * (i + j) + 1;
    const t = j - i + 1;
    if (t > 1) {
      hasTies = true;
      tieCorr += t * t * t - t;
    }
    for (let k = i; k <= j; k++) {
      if (absItems[k].d > 0) wPlus += avgRank;
      else wMinus += avgRank;
    }
    i = j + 1;
  }
  const wStat = Math.min(wPlus, wMinus);

  let wilcoxonPValue: number;
  let method: "exact-dp" | "normal-approx";
  if (!hasTies && nNonZero <= 20) {
    method = "exact-dp";
    const cdf = wilcoxonExactCdfTable(nNonZero);
    wilcoxonPValue = Math.min(1, 2 * cdf[Math.round(wStat)]);
  } else {
    method = "normal-approx";
    const meanW = (nNonZero * (nNonZero + 1)) / 4;
    const varW = (nNonZero * (nNonZero + 1) * (2 * nNonZero + 1) - 0.5 * tieCorr) / 24;
    if (varW <= 0) wilcoxonPValue = 1;
    else {
      const z = (Math.abs(wPlus - meanW) - 0.5) / Math.sqrt(varW);
      wilcoxonPValue = Math.min(1, 2 * (1 - normCdf(Math.max(0, z))));
    }
  }

  // Exact Walsh averages & Hodges-Lehmann pseudomedian (over all pairs)
  const walsh: number[] = [];
  for (let a = 0; a < nonZero.length; a++) {
    for (let b = a; b < nonZero.length; b++) walsh.push(0.5 * (nonZero[a] + nonZero[b]));
  }
  walsh.sort((x, y) => x - y);
  const mid = Math.floor(walsh.length / 2);
  const pseudomedian = walsh.length % 2 === 1 ? walsh[mid] : 0.5 * (walsh[mid - 1] + walsh[mid]);

  // Tukey CI index on Walsh averages
  const mWalsh = walsh.length;
  let kIdx = 0;
  if (!hasTies && nNonZero <= 20) {
    const cdf = wilcoxonExactCdfTable(nNonZero);
    for (let s = 0; s < cdf.length; s++) {
      if (cdf[s] <= alpha / 2) kIdx = s;
      else break;
    }
  } else {
    const n = nNonZero;
    const meanW = (n * (n + 1)) / 4;
    const sdW = Math.sqrt((n * (n + 1) * (2 * n + 1) - 0.5 * tieCorr) / 24);
    kIdx = Math.max(0, Math.ceil(meanW - normInv(1 - alpha / 2) * sdW - 0.5) - 1);
  }
  const loIdx = Math.min(mWalsh - 1, Math.max(0, kIdx));
  const hiIdx = Math.max(loIdx, Math.min(mWalsh - 1, mWalsh - 1 - kIdx));
  const ciLo = walsh[loIdx];
  const ciHi = walsh[hiIdx];

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Exact Sign Test p", signPValue < 0.0001 ? "<0.0001" : signPValue.toFixed(4), `+:${nPos} / −:${nNeg}`],
      ["Wilcoxon W+ / W−", `${wPlus.toFixed(1)} / ${wMinus.toFixed(1)}`, `W=${wStat.toFixed(1)}`],
      ["Wilcoxon p-value", wilcoxonPValue < 0.0001 ? "<0.0001" : wilcoxonPValue.toFixed(4), method],
      ["HL Pseudomedian", pseudomedian.toFixed(4), `${mWalsh} Walsh avgs`],
      [`Tukey ${((1 - alpha) * 100).toFixed(0)}% CI`, `[${ciLo.toFixed(4)}, ${ciHi.toFixed(4)}]`, `k=${loIdx}`],
    ],
  };

  return {
    ok: true, nPairs: pairs.length, nNonZero, nPos, nNeg, signPValue,
    wPlus, wMinus, wStat, hasTies, wilcoxonPValue, method, pseudomedian, ciLo, ciHi, tableData,
  };
}
