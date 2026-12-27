// Cochran's Q (Matched Binary Blocks) & Bowker's k×k Symmetry Suite (Roadmap S2-70).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface SuiteError {
  ok: false;
  error: string;
}

export interface CochranQSuccess {
  ok: true;
  blocks: number;
  treatments: number;
  qStat: number;
  df: number;
  pValue: number;
  rates: number[];
  discordantBlocks: number;
  labels: string[];
  tableData: TableData;
}

export type CochranQResult = CochranQSuccess | SuiteError;

export function parseBinaryBlocks(
  text: string,
): { ok: true; matrix: number[][] } | SuiteError {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 matched subject rows." };
  }
  const matrix: number[][] = [];
  let cols = -1;
  for (let r = 0; r < lines.length; r++) {
    const tokens = lines[r].split(/[,\t;\s]+/);
    if (cols < 0) cols = tokens.length;
    if (cols < 3) {
      return { ok: false, error: "Cochran's Q requires at least 3 matched treatments (columns)." };
    }
    if (tokens.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${tokens.length}.` };
    }
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      if (tokens[c].trim() === "") {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is empty.` };
      }
      const n = Number(tokens[c]);
      if (n !== 0 && n !== 1) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} must be binary (0 or 1).` };
      }
      row.push(n);
    }
    matrix.push(row);
  }
  return { ok: true, matrix };
}

export function computeCochranQ(input: {
  matrix: number[][];
  labels?: string[];
}): CochranQResult {
  const { matrix } = input;
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { ok: false, error: "Cochran's Q requires at least 2 matched blocks (rows)." };
  }
  const k = matrix[0]?.length ?? 0;
  if (k < 3) {
    return { ok: false, error: "Cochran's Q requires at least 3 treatments (columns)." };
  }
  const nBlocks = matrix.length;
  const colSums = new Array<number>(k).fill(0);
  let sumRowSq = 0;
  let discordantBlocks = 0;
  let totalOnes = 0;

  for (let i = 0; i < nBlocks; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i].length !== k) {
      return { ok: false, error: `Row ${i + 1} must have exactly ${k} binary values.` };
    }
    let rowSum = 0;
    for (let j = 0; j < k; j++) {
      const v = matrix[i][j];
      if (v !== 0 && v !== 1) {
        return { ok: false, error: "All entries must be strictly 0 or 1." };
      }
      colSums[j] += v;
      rowSum += v;
    }
    sumRowSq += rowSum * rowSum;
    totalOnes += rowSum;
    if (rowSum > 0 && rowSum < k) discordantBlocks++;
  }

  const denom = k * totalOnes - sumRowSq;
  const df = k - 1;
  let qStat = 0;
  let pValue = 1;
  if (denom > 0) {
    const meanCol = totalOnes / k;
    let sumColDiffSq = 0;
    for (let j = 0; j < k; j++) {
      const d = colSums[j] - meanCol;
      sumColDiffSq += d * d;
    }
    qStat = (k * (k - 1) * sumColDiffSq) / denom;
    pValue = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(qStat, df)));
  }

  const rates = colSums.map((s) => s / nBlocks);
  const labels =
    input.labels && input.labels.length === k
      ? input.labels
      : Array.from({ length: k }, (_, i) => `Tx ${i + 1}`);

  const tableData: TableData = {
    columns: ["Item", "Value", "Notes"],
    rows: [
      ["Cochran's Q", qStat.toFixed(3), `df = ${df}, p = ${pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4)}`],
      ["Matched Blocks", String(nBlocks), `${discordantBlocks} discordant`],
      ...labels.map((label, j): (string | null)[] => [
        label,
        `${(rates[j] * 100).toFixed(1)}%`,
        `${colSums[j]} / ${nBlocks} positive`,
      ]),
    ],
  };

  return {
    ok: true,
    blocks: nBlocks,
    treatments: k,
    qStat,
    df,
    pValue,
    rates,
    discordantBlocks,
    labels,
    tableData,
  };
}

export interface BowkerSuccess {
  ok: true;
  k: number;
  total: number;
  chi2: number;
  df: number;
  pValue: number;
  upperSum: number;
  lowerSum: number;
  netShiftPct: number;
  tableData: TableData;
}

export type BowkerResult = BowkerSuccess | SuiteError;

export function parseSquareCounts(
  text: string,
): { ok: true; matrix: number[][] } | SuiteError {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 rows for a square paired matrix." };
  }
  const k = lines.length;
  const matrix: number[][] = [];
  for (let r = 0; r < k; r++) {
    const tokens = lines[r].split(/[,\t;\s]+/);
    if (tokens.length !== k) {
      return { ok: false, error: `Matrix must be square: row ${r + 1} expected ${k} cols, got ${tokens.length}.` };
    }
    const row: number[] = [];
    for (let c = 0; c < k; c++) {
      if (tokens[c].trim() === "") {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is empty.` };
      }
      const n = Number(tokens[c]);
      if (!Number.isInteger(n) || n < 0) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} must be an integer count >= 0.` };
      }
      row.push(n);
    }
    matrix.push(row);
  }
  return { ok: true, matrix };
}

export function computeBowkerSymmetry(input: { matrix: number[][] }): BowkerResult {
  const { matrix } = input;
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { ok: false, error: "Bowker test requires a square k×k matrix (k >= 2)." };
  }
  const k = matrix.length;
  let total = 0;
  for (let i = 0; i < k; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i].length !== k) {
      return { ok: false, error: `Matrix must be square (${k}×${k}).` };
    }
    for (let j = 0; j < k; j++) {
      const v = matrix[i][j];
      if (!Number.isInteger(v) || v < 0) {
        return { ok: false, error: "All matrix counts must be integer counts >= 0." };
      }
      total += v;
    }
  }
  if (total < 2) {
    return { ok: false, error: "Total count N must be at least 2." };
  }

  let chi2 = 0;
  let activePairs = 0;
  let upperSum = 0;
  let lowerSum = 0;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const u = matrix[i][j];
      const l = matrix[j][i];
      upperSum += u;
      lowerSum += l;
      if (u + l > 0) {
        chi2 += ((u - l) * (u - l)) / (u + l);
        activePairs++;
      }
    }
  }
  const df = activePairs;
  const pValue = df > 0 ? Math.min(1, Math.max(0, 1 - centralChiSquareCdf(chi2, df))) : 1;
  const netShiftPct = ((upperSum - lowerSum) / total) * 100;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Bowker χ²", chi2.toFixed(3), `df = ${df}, p = ${pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4)}`],
      ["Upper Off-Diagonal", String(upperSum), "Row < Col shifts"],
      ["Lower Off-Diagonal", String(lowerSum), "Row > Col shifts"],
      ["Net Shift (%)", `${netShiftPct.toFixed(1)}%`, `N = ${total}, ${k}×${k}`],
    ],
  };

  return { ok: true, k, total, chi2, df, pValue, upperSum, lowerSum, netShiftPct, tableData };
}
