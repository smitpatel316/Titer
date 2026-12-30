// Kendall's Coefficient of Concordance W with Tie Correction (Roadmap S2-270).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseRaterMatrixText(raw: string): Result<{ matrix: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 items (rows) and 2 raters (columns)." };
  const bad = /^(nan|inf(inity)?)$/i;
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length < 2) return { ok: false, error: "Each row needs at least 2 rater columns." };
  if (first.some((t) => bad.test(t))) return { ok: false, error: "First row contains NaN/Infinity." };
  const hasHeader = first.every((t) => !Number.isFinite(Number(t)));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length < 3) return { ok: false, error: "Provide at least 3 numeric item rows." };

  const matrix: number[][] = [];
  let expectedCols = -1;
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length < 2) return { ok: false, error: `Row ${i + 1} needs at least 2 columns.` };
    if (expectedCols === -1) expectedCols = toks.length;
    if (toks.length !== expectedCols) return { ok: false, error: `Row ${i + 1} has ${toks.length} columns; expected ${expectedCols}.` };
    if (toks.some((t) => bad.test(t))) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    const vals = toks.map(Number);
    if (vals.some((v) => !Number.isFinite(v))) return { ok: false, error: `Row ${i + 1} contains non-numeric values.` };
    matrix.push(vals);
  }
  return finiteOk({ ok: true, matrix });
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a; let sum = 1 / a; let del = sum;
    for (let n = 1; n <= 200; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a; let c = 1 / 1e-30; let d = 1 / b; let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function rankColumnWithTies(col: number[]): { ranks: number[]; tieSum: number } {
  const n = col.length;
  const idx = col.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let tieSum = 0;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && idx[j + 1].v === idx[i].v) j++;
    const avg = (i + j) / 2 + 1;
    const t = j - i + 1;
    if (t > 1) tieSum += t * t * t - t;
    for (let m = i; m <= j; m++) ranks[idx[m].i] = avg;
    i = j + 1;
  }
  return { ranks, tieSum };
}

export interface KendallWResult {
  nItems: number;
  kRaters: number;
  w: number;
  chiSq: number;
  df: number;
  pValue: number;
  meanSpearman: number;
  tableData: TableData;
}

export function computeKendallWConcordance(input: { matrix: number[][] }): Result<KendallWResult> {
  const mat = input?.matrix;
  if (!Array.isArray(mat) || mat.length < 3) {
    return { ok: false, error: "Provide at least 3 items (rows)." };
  }
  const kRaters = mat[0]?.length ?? 0;
  if (kRaters < 2 || mat.some((r) => !Array.isArray(r) || r.length !== kRaters || r.some((v) => !Number.isFinite(v)))) {
    return { ok: false, error: "All rows must have matching finite numeric counts (>= 2 raters)." };
  }
  const nItems = mat.length;
  const rowSums = new Array<number>(nItems).fill(0);
  let totalTieTerm = 0;

  const rankCols: number[][] = [];
  for (let j = 0; j < kRaters; j++) {
    const col = mat.map((r) => r[j]);
    const { ranks, tieSum } = rankColumnWithTies(col);
    rankCols.push(ranks);
    totalTieTerm += tieSum;
    for (let i = 0; i < nItems; i++) rowSums[i] += ranks[i];
  }

  const rBar = (kRaters * (nItems + 1)) / 2;
  const s = rowSums.reduce((acc, r) => acc + (r - rBar) * (r - rBar), 0);
  const denom = kRaters * kRaters * (nItems * nItems * nItems - nItems) - kRaters * totalTieTerm;
  if (denom <= 1e-12) return { ok: false, error: "Zero rank variance (all tied within raters)." };

  const w = Math.max(0, Math.min(1, (12 * s) / denom));
  const df = nItems - 1;
  const chiSq = kRaters * df * w;
  const pValue = Math.min(1, Math.max(0, 1 - gammaP(df / 2, chiSq / 2)));
  // Actual mean pairwise Spearman (Pearson on rank columns). The identity
  // (kW-1)/(k-1) only holds when every rater has the same tie pattern;
  // with a constant rater it fabricates a value for undefined pairs.
  let spearSum = 0; let spearPairs = 0;
  for (let aIdx = 0; aIdx < kRaters; aIdx++) {
    for (let bIdx = aIdx + 1; bIdx < kRaters; bIdx++) {
      const ra = rankCols[aIdx]; const rb = rankCols[bIdx];
      const ma = ra.reduce((s, v) => s + v, 0) / nItems;
      const mb = rb.reduce((s, v) => s + v, 0) / nItems;
      let cov = 0; let va = 0; let vb = 0;
      for (let i = 0; i < nItems; i++) { cov += (ra[i] - ma) * (rb[i] - mb); va += (ra[i] - ma) ** 2; vb += (rb[i] - mb) ** 2; }
      if (va > 0 && vb > 0) { spearSum += cov / Math.sqrt(va * vb); spearPairs++; }
    }
  }
  if (spearPairs === 0) return { ok: false, error: "Mean pairwise Spearman undefined: fewer than 2 raters vary." };
  const meanSpearman = spearSum / spearPairs;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["Items / Raters", `${nItems} / ${kRaters}`, `df=${df}`],
      ["Kendall's W (tie-adj.)", w.toFixed(4), `S=${s.toFixed(2)}`],
      ["Friedman χ²", chiSq.toFixed(3), `p=${pValue.toFixed(4)}`],
      ["Mean pairwise Spearman r̄_s", meanSpearman.toFixed(4), `mean of ${spearPairs} defined pair(s)`],
    ],
  };

  return finiteOk({ ok: true, nItems, kRaters, w, chiSq, df, pValue, meanSpearman, tableData });
}
