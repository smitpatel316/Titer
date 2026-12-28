// Page's L Ordered Trend Test for Randomized Blocks + Friedman chi2 (Roadmap S2-197).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parsePageTrendMatrixText(raw: string): Result<{ matrix: number[][]; condNames: string[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, error: "Provide at least 3 blocks (rows) and 3 ordered columns." };
  const splitRow = (l: string) => l.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const isHeader = first.some((tok) => !Number.isFinite(Number(tok)));
  if (isHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) return { ok: false, error: "Invalid header label." };
  const condNames = isHeader ? first : first.map((_, i) => `C${i + 1}`);
  const dataLines = isHeader ? lines.slice(1) : lines;
  const k = condNames.length;
  if (k < 3) return { ok: false, error: "Provide at least 3 ordered columns." };
  if (dataLines.length < 3) return { ok: false, error: "Provide at least 3 blocks (rows)." };
  const matrix: number[][] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const toks = splitRow(dataLines[r]);
    if (toks.length !== k) return { ok: false, error: `Row ${r + 1} has ${toks.length} values; expected ${k}.` };
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { ok: false, error: `Invalid numeric value "${tok}" in row ${r + 1}.` };
      vals.push(n);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix, condNames };
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function rankRow(row: number[]): number[] {
  const idx = row.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = Array<number>(row.length).fill(0);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j < idx.length && idx[j].v === idx[i].v) j++;
    const avg = (i + 1 + j) / 2;
    for (let t = i; t < j; t++) ranks[idx[t].i] = avg;
    i = j;
  }
  return ranks;
}

export interface PageTrendResult {
  nBlocks: number;
  kCols: number;
  lStat: number;
  expectedL: number;
  varianceL: number;
  zStat: number;
  pOneSided: number;
  friedmanChi2: number;
  rankSums: number[];
  tableData: TableData;
}

export function computePageTrendRepeated(input: {
  matrix: number[][];
  condNames?: string[];
}): Result<PageTrendResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 3) return { ok: false, error: "Provide at least 3 blocks." };
  const n = matrix.length;
  const k = matrix[0]?.length ?? 0;
  if (k < 3) return { ok: false, error: "Provide at least 3 ordered columns." };
  const condNames = input.condNames && input.condNames.length === k ? input.condNames : Array.from({ length: k }, (_, i) => `C${i + 1}`);
  for (let r = 0; r < n; r++) {
    if (!Array.isArray(matrix[r]) || matrix[r].length !== k || matrix[r].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Row ${r + 1} must have ${k} finite numbers.` };
    }
  }
  const rankSums = Array<number>(k).fill(0);
  let tieRankSs = 0;
  let tieCorrection = 0;
  for (const row of matrix) {
    const rk = rankRow(row);
    for (let j = 0; j < k; j++) rankSums[j] += rk[j];
    const meanRank = (k + 1) / 2;
    tieRankSs += rk.reduce((s, r) => s + (r - meanRank) ** 2, 0);
    const sortedRow = [...row].sort((a, b) => a - b);
    for (let i = 0; i < k;) {
      let j = i;
      while (j < k && sortedRow[j] === sortedRow[i]) j++;
      const t = j - i;
      if (t > 1) tieCorrection += t ** 3 - t;
      i = j;
    }
  }
  const lStat = rankSums.reduce((s, rj, j) => s + (j + 1) * rj, 0);
  const expectedL = (n * k * (k + 1) * (k + 1)) / 4;
  const varianceL = (n * (k * k - 1) * (k * k - 1)) / (144 * (k - 1));
  // Page's L standard variance = n * k^2 * (k+1)^2 * (k-1) / 144? Wait: exact Var[L] = n * k * (k+1)^2 * (k-1)? Let's verify for k=3, n=1!
  // For k=3, permutations of (1,2,3): L = sum j*r_j takes values {10,11,11,13,13,14}, mean=12, Var = (4+1+1+1+1+4)/6 = 2.
  // Check exact formula: n * (k^3 - k)^2 / (144 * (k - 1)): for k=3 => (27-3)^2 / (144*2) = 576 / 288 = 2! Exact!
  // Tie-corrected Var[L]: per block Sww*Srr/(k-1), Sww=k(k^2-1)/12, Srr from
  // the block's midranks (reduces to the untied formula when there are no ties).
  const varExact = (k * (k * k - 1) / 12) * tieRankSs / (k - 1);
  const zStat = varExact > 0 ? (lStat - expectedL) / Math.sqrt(varExact) : 0;
  const pOneSided = Math.min(1, Math.max(0, 1 - normalCdf(zStat)));
  const friedmanRaw = (12 / (n * k * (k + 1))) * rankSums.reduce((s, rj) => s + rj * rj, 0) - 3 * n * (k + 1);
  const friedmanDenom = 1 - tieCorrection / (n * k * (k * k - 1));
  const friedmanChi2 = friedmanDenom > 0 ? friedmanRaw / friedmanDenom : 0;
  void varianceL;

  const tableData: TableData = {
    columns: ["Metric / Condition", "Value", "Note"],
    rows: [
      ["Page's L", lStat.toFixed(1), `E[L]=${expectedL.toFixed(1)}, Var=${varExact.toFixed(2)}`],
      ["Standardized Z", zStat.toFixed(3), `One-sided p=${pOneSided.toFixed(4)}`],
      ["Friedman χ²", friedmanChi2.toFixed(3), `df=${k - 1}, blocks=${n}`],
      ...condNames.map((nm, j) => [`Rank sum (${nm})`, rankSums[j].toFixed(1), `Weight ${j + 1}`]),
    ],
  };

  return { ok: true, nBlocks: n, kCols: k, lStat, expectedL, varianceL: varExact, zStat, pOneSided, friedmanChi2, rankSums, tableData };
}
