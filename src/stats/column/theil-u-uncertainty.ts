// Theil's uncertainty coefficients U(Y|X), U(X|Y), symmetric U, and mutual information I(X;Y) (Roadmap S2-503).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseTheilUMatrixText(raw: string): Result<{ counts: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter at least 2 rows of non-negative counts." };
  if (lines.length > 50) return { ok: false, error: "At most 50 rows supported." };
  const counts: number[][] = [];
  let cols = 0;
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 2) return { ok: false, error: `Row ${i + 1} must have at least 2 columns.` };
    if (i === 0) cols = tokens.length;
    else if (tokens.length !== cols) return { ok: false, error: `Row ${i + 1} has ${tokens.length} columns; expected ${cols}.` };
    if (tokens.length > 50) return { ok: false, error: "At most 50 columns supported." };
    const row = tokens.map(strictNum);
    if (!row.every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: `Row ${i + 1} must contain integer counts >= 0.` };
    counts.push(row);
  }
  return { ok: true, counts };
}

export interface TheilUInput {
  counts: number[][];
}

export interface TheilUResult {
  rows: number;
  cols: number;
  totalN: number;
  hRowBits: number;
  hColBits: number;
  hJointBits: number;
  mutualInfoBits: number;
  uColGivenRow: number;
  uRowGivenCol: number;
  uSymmetric: number;
  tableData: TableData;
}

export function computeTheilU(input: TheilUInput): Result<TheilUResult> {
  const { counts } = input;
  if (!Array.isArray(counts) || counts.length < 2 || counts.length > 50) {
    return { ok: false, error: "counts must be an R x C matrix with R in 2..50." };
  }
  const r = counts.length;
  const c = Array.isArray(counts[0]) ? counts[0].length : 0;
  if (c < 2 || c > 50) return { ok: false, error: "counts must have C in 2..50 columns." };

  let maxVal = 0;
  for (let i = 0; i < r; i++) {
    const row = counts[i];
    if (!Array.isArray(row) || row.length !== c) return { ok: false, error: `Row ${i + 1} length mismatch; expected ${c}.` };
    for (let j = 0; j < c; j++) {
      const v = row[j];
      if (!Number.isInteger(v) || v < 0) return { ok: false, error: "All table cells must be integer counts >= 0." };
      if (v > maxVal) maxVal = v;
    }
  }
  if (maxVal === 0) return { ok: false, error: "Table total count N must be > 0." };

  const rowSums = new Float64Array(r);
  const colSums = new Float64Array(c);
  let scaledN = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      const s = counts[i][j] / maxVal;
      rowSums[i] += s;
      colSums[j] += s;
      scaledN += s;
    }
  }

  let hRowBits = 0;
  for (let i = 0; i < r; i++) {
    const p = rowSums[i] / scaledN;
    if (p > 0) hRowBits -= p * Math.log2(p);
  }
  let hColBits = 0;
  for (let j = 0; j < c; j++) {
    const p = colSums[j] / scaledN;
    if (p > 0) hColBits -= p * Math.log2(p);
  }
  if (hRowBits <= 0 || hColBits <= 0) {
    return { ok: false, error: "Both row and column marginals must have at least 2 non-zero categories (positive entropy)." };
  }

  let hJointBits = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      const p = (counts[i][j] / maxVal) / scaledN;
      if (p > 0) hJointBits -= p * Math.log2(p);
    }
  }
  const mutualInfoBits = Math.max(0, hRowBits + hColBits - hJointBits);
  const uColGivenRow = Math.min(1, mutualInfoBits / hColBits);
  const uRowGivenCol = Math.min(1, mutualInfoBits / hRowBits);
  const uSymmetric = Math.min(1, (2 * mutualInfoBits) / (hRowBits + hColBits));
  const totalN = scaledN * maxVal;

  return finiteOk({
    ok: true,
    rows: r, cols: c, totalN, hRowBits, hColBits, hJointBits, mutualInfoBits, uColGivenRow, uRowGivenCol, uSymmetric,
    tableData: {
      columns: ["Theil Uncertainty Metric", "Value", "Notes"],
      rows: [
        ["Dimensions (R x C) / Total N", `${String(r)} x ${String(c)} / ${totalN.toFixed(1)}`, "Entropy in bits (base-2)"],
        ["H(X) / H(Y) / H(X,Y) (bits)", `${hRowBits.toFixed(4)} / ${hColBits.toFixed(4)} / ${hJointBits.toFixed(4)}`, "Marginal & joint Shannon entropies"],
        ["Mutual information I(X;Y) (bits)", mutualInfoBits.toFixed(4), "H(X) + H(Y) - H(X,Y)"],
        ["Theil U(Y|X) (col given row)", uColGivenRow.toFixed(4), "I(X;Y) / H(Y) (uncertainty reduction in Y)"],
        ["Theil U(X|Y) (row given col)", uRowGivenCol.toFixed(4), "I(X;Y) / H(X) (uncertainty reduction in X)"],
        ["Symmetric Theil U", uSymmetric.toFixed(4), "2 * I(X;Y) / (H(X) + H(Y))"],
      ],
    },
  });
}
