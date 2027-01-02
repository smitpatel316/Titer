// Fowlkes-Mallows Index (FM), Rand Index (RI), and Hubert-Arabie Adjusted Rand Index (ARI) (Roadmap S2-510).
// Reference: Fowlkes & Mallows (1983), JASA 78(383):553-569; Hubert & Arabie (1985), J Classif 2:193-218.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export interface FowlkesMallowsInput {
  counts: number[][];
}

export interface FowlkesMallowsResult {
  rows: number;
  cols: number;
  totalN: number | null;
  tpPairs: number | null;
  fpPairs: number | null;
  fnPairs: number | null;
  tnPairs: number | null;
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
  const counts: number[][] = [];
  let expectedCols = -1;
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;\t]+/).filter(Boolean);
    if (tokens.length < 2) return { ok: false, error: `Row ${i + 1} must have at least 2 columns.` };
    if (expectedCols === -1) expectedCols = tokens.length;
    else if (tokens.length !== expectedCols) return { ok: false, error: `Row ${i + 1} has ${tokens.length} columns; expected ${expectedCols}.` };
    const row: number[] = [];
    for (const tok of tokens) {
      const v = Number(tok);
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) {
        return { ok: false, error: `Row ${i + 1} contains non-integer or negative count '${tok}'.` };
      }
      row.push(v);
    }
    counts.push(row);
  }
  return { ok: true, counts };
}

// C(n, 2) / scale^2 given x = n / scale: 0.5 * x * (x - 1/scale).
function choose2FromScaled(x: number, scale: number): number {
  if (x < 2 / scale) return 0;
  return 0.5 * x * (x - 1 / scale);
}

export function computeFowlkesMallows(input: FowlkesMallowsInput): FowlkesMallowsOutput {
  const { counts } = input;
  if (!Array.isArray(counts) || counts.length < 2) {
    return { ok: false, error: "counts must be a 2D matrix with at least 2 rows and 2 columns." };
  }
  const rows = counts.length;
  const cols = Array.isArray(counts[0]) ? counts[0].length : 0;
  if (cols < 2) return { ok: false, error: "counts must have at least 2 columns." };

  let maxCell = 0;
  for (let r = 0; r < rows; r++) {
    if (!Array.isArray(counts[r]) || counts[r].length !== cols) {
      return { ok: false, error: "All rows in counts must have the same number of columns." };
    }
    for (let c = 0; c < cols; c++) {
      const v = counts[r][c];
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) {
        return { ok: false, error: "All contingency counts must be finite non-negative integers." };
      }
      if (v > maxCell) maxCell = v;
    }
  }
  if (maxCell === 0) {
    return { ok: false, error: "Total sample count N must be >= 2." };
  }
  // Sweep210: all sums scaled by max cell. Raw row/total sums and the
  // totalN^2 rescale overflowed for diag counts 5e159, rejecting
  // FM/RI/ARI = 1; raw pair counts that overflow are reported null.
  const scale = maxCell;
  const rowSumsS = new Array<number>(rows).fill(0);
  const colSumsS = new Array<number>(cols).fill(0);
  let totalS = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = counts[r][c] / scale;
      rowSumsS[r] += s;
      colSumsS[c] += s;
      totalS += s;
    }
  }
  const totalN = totalS * scale;
  if (totalN < 2) {
    return { ok: false, error: "Total sample count N must be >= 2." };
  }
  const totalPairsS = choose2FromScaled(totalS, scale);
  let sumNij2S = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sumNij2S += choose2FromScaled(counts[r][c] / scale, scale);
    }
  }
  let sumRow2S = 0;
  for (let r = 0; r < rows; r++) sumRow2S += choose2FromScaled(rowSumsS[r], scale);
  let sumCol2S = 0;
  for (let c = 0; c < cols; c++) sumCol2S += choose2FromScaled(colSumsS[c], scale);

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
  const pairOrNull = (v: number) => {
    const raw = Math.round(v * scale2);
    return Number.isFinite(raw) ? raw : null;
  };
  const tpPairs = pairOrNull(tpS);
  const fpPairs = pairOrNull(fpS);
  const fnPairs = pairOrNull(fnS);
  const tnPairs = pairOrNull(tnS);
  const totalNOut = Number.isFinite(totalN) ? totalN : null;

  const band = adjustedRandIndex >= 0.8
    ? "Strong partition agreement (ARI >= 0.80)"
    : adjustedRandIndex >= 0.5
      ? "Moderate partition agreement (0.50 <= ARI < 0.80)"
      : "Weak or chance-level partition agreement (ARI < 0.50)";

  return finiteOk({
    ok: true,
    rows,
    cols,
    totalN: totalNOut,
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
        ["Matrix size / N", `${String(rows)}x${String(cols)} (N=${totalNOut === null ? "undefined (overflow)" : String(totalNOut)})`, "True classes (rows) vs predicted clusters (cols)"],
        ["Fowlkes-Mallows (FM)", fowlkesMallows.toFixed(6), "Geometric mean of pairwise precision & recall"],
        ["Adjusted Rand Index (ARI)", adjustedRandIndex.toFixed(6), band],
        ["Unadjusted Rand Index (RI)", randIndex.toFixed(6), "(TP + TN) / C(N, 2)"],
        ["Pair counts (TP / FP / FN / TN)", [tpPairs, fpPairs, fnPairs, tnPairs].map((v) => (v === null ? "undefined (overflow)" : String(v))).join(" / "), totalN > 134217728 ? "Approximate pairwise co-clustering counts (beyond 2^53)" : "Exact pairwise co-clustering counts"],
      ],
    },
  });
}
