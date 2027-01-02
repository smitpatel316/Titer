// Fowlkes-Mallows Index (FM), Rand Index (RI), and Hubert-Arabie Adjusted Rand Index (ARI) (Roadmap S2-510).
// Reference: Fowlkes & Mallows (1983), JASA 78(383):553-569; Hubert & Arabie (1985), J Classif 2:193-218.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));

export interface FowlkesMallowsInput {
  counts: number[][];
}

export interface FowlkesMallowsResult {
  rows: number;
  cols: number;
  totalN: number;
  tpPairs: number;
  fpPairs: number;
  fnPairs: number;
  tnPairs: number;
  fowlkesMallows: number;
  randIndex: number;
  adjustedRandIndex: number;
  band: string;
  tableData: TableData;
}

export type FowlkesMallowsOutput =
  | ({ ok: true } & FowlkesMallowsResult)
  | { ok: false; error: string };

export function parseClusterMatrixText(text: string): { ok: true; counts: number[][] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide at least 2 rows of non-negative integer counts." };
  if (lines.length > 50) return { ok: false, error: "At most 50 rows supported (matrix at most 50x50)." };
  const counts: number[][] = [];
  let expectedCols = -1;
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;\t]+/).filter(Boolean);
    if (tokens.length < 2) return { ok: false, error: `Row ${i + 1} must have at least 2 columns.` };
    if (expectedCols === -1) expectedCols = tokens.length;
    else if (tokens.length !== expectedCols) return { ok: false, error: `Row ${i + 1} has ${tokens.length} columns; expected ${expectedCols}.` };
    const row: number[] = [];
    for (const tok of tokens) {
      const v = strictNum(tok);
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) {
        return { ok: false, error: `Row ${i + 1} contains non-integer or negative count '${tok}'.` };
      }
      row.push(v);
    }
    counts.push(row);
  }
  return { ok: true, counts };
}

function choose2Scaled(n: number, scale: number): number {
  if (n < 2) return 0;
  return 0.5 * (n / scale) * ((n - 1) / scale);
}

export function computeFowlkesMallows(input: FowlkesMallowsInput): FowlkesMallowsOutput {
  const { counts } = input;
  if (!Array.isArray(counts) || counts.length < 2 || counts.length > 50) {
    return { ok: false, error: "counts must be a 2D matrix with 2-50 rows and 2-50 columns." };
  }
  const rows = counts.length;
  const cols = Array.isArray(counts[0]) ? counts[0].length : 0;
  if (cols < 2 || cols > 50) return { ok: false, error: "counts must have 2-50 columns (matrix at most 50x50)." };

  const rowSums = new Array<number>(rows).fill(0);
  const colSums = new Array<number>(cols).fill(0);
  let totalN = 0;
  for (let r = 0; r < rows; r++) {
    if (!Array.isArray(counts[r]) || counts[r].length !== cols) {
      return { ok: false, error: "All rows in counts must have the same number of columns." };
    }
    for (let c = 0; c < cols; c++) {
      const v = counts[r][c];
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) {
        return { ok: false, error: "All contingency counts must be finite non-negative integers." };
      }
      rowSums[r] += v;
      colSums[c] += v;
      totalN += v;
    }
  }
  if (!Number.isFinite(totalN) || totalN < 2) {
    return { ok: false, error: "Total sample count N must be >= 2." };
  }

  // Overflow-safe scaled choose-2 computation (divided by totalN^2)
  const scale = totalN;
  const totalPairsS = choose2Scaled(totalN, scale);
  let sumNij2S = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sumNij2S += choose2Scaled(counts[r][c], scale);
    }
  }
  let sumRow2S = 0;
  for (let r = 0; r < rows; r++) sumRow2S += choose2Scaled(rowSums[r], scale);
  let sumCol2S = 0;
  for (let c = 0; c < cols; c++) sumCol2S += choose2Scaled(colSums[c], scale);

  if (sumRow2S <= 0 || sumCol2S <= 0) {
    return { ok: false, error: "Both clusterings must have at least one same-cluster pair (row/column count >= 2)." };
  }

  const tpS = sumNij2S;
  const fnS = Math.max(0, sumRow2S - tpS);
  const fpS = Math.max(0, sumCol2S - tpS);
  const tnS = Math.max(0, totalPairsS - tpS - fnS - fpS);

  const fowlkesMallows = Math.max(0, Math.min(1, tpS / Math.sqrt(sumRow2S * sumCol2S)));
  const randIndex = Math.max(0, Math.min(1, (tpS + tnS) / totalPairsS));

  const expectedS = (sumRow2S * sumCol2S) / totalPairsS;
  const maxIndexS = 0.5 * (sumRow2S + sumCol2S);
  const denomAri = maxIndexS - expectedS;
  const adjustedRandIndex = denomAri <= 0 ? (tpS === maxIndexS ? 1 : 0) : (tpS - expectedS) / denomAri;

  const scale2 = scale * scale;
  // Saturate auxiliary pair counts instead of overflowing to Infinity.
  const satPairs = (v: number) => Math.min(Number.MAX_VALUE, Math.round(v * scale2));
  const tpPairs = satPairs(tpS);
  const fpPairs = satPairs(fpS);
  const fnPairs = satPairs(fnS);
  const tnPairs = satPairs(tnS);
  // Beyond 2^53 pair counts are not exact integers; label/display approx.
  const pairsApprox = totalN > 134217728;
  const fmtPairs = (v: number) => (v > 9007199254740992 ? v.toExponential(6) : String(v));

  const band = adjustedRandIndex >= 0.8
    ? "Strong partition agreement (ARI >= 0.80)"
    : adjustedRandIndex >= 0.5
      ? "Moderate partition agreement (0.50 <= ARI < 0.80)"
      : "Weak or chance-level partition agreement (ARI < 0.50)";

  return finiteOk({
    ok: true,
    rows,
    cols,
    totalN,
    tpPairs,
    fpPairs,
    fnPairs,
    tnPairs,
    fowlkesMallows,
    randIndex,
    adjustedRandIndex,
    band,
    tableData: {
      columns: ["Clustering Partition Metric", "Value", "Notes"],
      rows: [
        ["Matrix size / N", `${String(rows)}x${String(cols)} (N=${String(totalN)})`, "True classes (rows) vs predicted clusters (cols)"],
        ["Fowlkes-Mallows (FM)", fowlkesMallows.toFixed(6), "Geometric mean of pairwise precision & recall"],
        ["Adjusted Rand Index (ARI)", adjustedRandIndex.toFixed(6), band],
        ["Unadjusted Rand Index (RI)", randIndex.toFixed(6), "(TP + TN) / C(N, 2)"],
        ["Pair counts (TP / FP / FN / TN)", `${fmtPairs(tpPairs)} / ${fmtPairs(fpPairs)} / ${fmtPairs(fnPairs)} / ${fmtPairs(tnPairs)}`, pairsApprox ? "Approximate pairwise co-clustering counts (beyond 2^53, scientific notation)" : "Exact pairwise co-clustering counts"],
      ],
    },
  });
}
