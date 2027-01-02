// V-Measure, Homogeneity (h), Completeness (c), and Arithmetic NMI (Roadmap S2-512).
// Reference: Rosenberg & Hirschberg (2007), EMNLP-CoNLL 2007, pp. 410-420.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

// Sweep210 display: never render a small real result as 0.0000.
const fmtSig = (v: number): string =>
  v !== 0 && Math.abs(v) < 0.00005 ? v.toExponential(3) : Math.abs(v) >= 1000000 ? v.toExponential(4) : v.toFixed(4);

// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));

export interface VMeasureInput {
  counts: number[][];
  beta: number;
}

export interface VMeasureResult {
  rows: number;
  cols: number;
  totalN: number | null;
  beta: number;
  entropyC: number;
  entropyK: number;
  mutualInfo: number;
  homogeneity: number;
  completeness: number;
  vMeasure: number;
  nmiArithmetic: number;
  band: string;
  tableData: TableData;
}

export type VMeasureOutput =
  | ({ ok: true } & VMeasureResult)
  | { ok: false; error: string };

export function parseVMeasureMatrixText(text: string): { ok: true; counts: number[][] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide at least 2 rows of non-negative counts." };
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
      if (!Number.isInteger(v) || v < 0) return { ok: false, error: `Row ${i + 1} has invalid count '${tok}' (integer counts >= 0).` };
      row.push(v);
    }
    counts.push(row);
  }
  return { ok: true, counts };
}

export function computeVMeasure(input: VMeasureInput): VMeasureOutput {
  const { counts, beta } = input;
  if (!Number.isFinite(beta) || beta <= 0 || beta > 100) {
    return { ok: false, error: "beta must be finite, > 0, and <= 100." };
  }
  if (!Array.isArray(counts) || counts.length < 2 || counts.length > 50) {
    return { ok: false, error: "counts must be a 2D matrix with 2-50 rows and 2-50 columns." };
  }
  const rows = counts.length;
  const cols = Array.isArray(counts[0]) ? counts[0].length : 0;
  if (cols < 2 || cols > 50) return { ok: false, error: "counts must have 2-50 columns (matrix at most 50x50)." };

  let maxCell = 0;
  for (let r = 0; r < rows; r++) {
    if (!Array.isArray(counts[r]) || counts[r].length !== cols) {
      return { ok: false, error: "All rows in counts must have equal column count." };
    }
    for (let c = 0; c < cols; c++) {
      const v = counts[r][c];
      if (!Number.isInteger(v) || v < 0) return { ok: false, error: "All counts must be integers >= 0." };
      if (v > maxCell) maxCell = v;
    }
  }
  if (maxCell <= 0) return { ok: false, error: "Total count N must be > 0." };

  // Scaled sums prevent overflow on huge counts
  const rowS = new Array<number>(rows).fill(0);
  const colS = new Array<number>(cols).fill(0);
  let totalS = 0;
  let totalN = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = counts[r][c] / maxCell;
      rowS[r] += s;
      colS[c] += s;
      totalS += s;
      totalN += counts[r][c];
    }
  }

  let entropyC = 0;
  for (let r = 0; r < rows; r++) {
    if (rowS[r] > 0) {
      const p = rowS[r] / totalS;
      entropyC -= p * Math.log(p);
    }
  }
  let entropyK = 0;
  for (let c = 0; c < cols; c++) {
    if (colS[c] > 0) {
      const p = colS[c] / totalS;
      entropyK -= p * Math.log(p);
    }
  }

  let condCgivenK = 0;
  let condKgivenC = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = counts[r][c] / maxCell;
      if (s > 0) {
        const pJoint = s / totalS;
        condCgivenK -= pJoint * Math.log(s / colS[c]);
        condKgivenC -= pJoint * Math.log(s / rowS[r]);
      }
    }
  }

  const mutualInfo = Math.max(0, entropyC - condCgivenK);
  // Sweep210: only an exactly-zero entropy (single class/cluster) forces
  // homogeneity/completeness to 1; a tiny positive entropy must still be
  // divided through, not short-circuited by an absolute 1e-15 threshold.
  const homogeneity = entropyC === 0 ? 1 : Math.max(0, Math.min(1, 1 - condCgivenK / entropyC));
  const completeness = entropyK === 0 ? 1 : Math.max(0, Math.min(1, 1 - condKgivenC / entropyK));
  const denomV = beta * homogeneity + completeness;
  const vMeasure = denomV <= 0 ? 0 : Math.max(0, Math.min(1, ((1 + beta) * homogeneity * completeness) / denomV));
  const nmiArithmetic = entropyC + entropyK === 0 ? 1 : Math.max(0, Math.min(1, (2 * mutualInfo) / (entropyC + entropyK)));

  const band = vMeasure >= 0.85
    ? "High cluster fidelity (V >= 0.85)"
    : vMeasure >= 0.6
      ? "Moderate cluster fidelity (0.60 <= V < 0.85)"
      : "Low cluster fidelity (V < 0.60)";

  return finiteOk({
    ok: true,
    rows,
    cols,
    // Sweep210: null when the raw total overflows; never silently
    // substitute the scaled total (2 instead of 2e308).
    totalN: Number.isFinite(totalN) ? totalN : null,
    beta,
    entropyC,
    entropyK,
    mutualInfo,
    homogeneity,
    completeness,
    vMeasure,
    nmiArithmetic,
    band,
    tableData: {
      columns: ["V-Measure Clustering Metric", "Value", "Notes"],
      rows: [
        ["V-Measure (V_beta)", vMeasure.toFixed(6), `beta = ${fmtSig(beta)} (${band})`],
        ["Homogeneity (h)", homogeneity.toFixed(6), "1 - H(C|K)/H(C); each cluster contains a single class"],
        ["Completeness (c)", completeness.toFixed(6), "1 - H(K|C)/H(K); all members of a class share one cluster"],
        ["Arithmetic NMI", nmiArithmetic.toFixed(6), "2 * I(C;K) / (H(C) + H(K))"],
        ["H(C) / H(K) / I(C;K) (nats)", `${entropyC.toFixed(4)} / ${entropyK.toFixed(4)} / ${mutualInfo.toFixed(4)}`, `Matrix ${String(rows)}x${String(cols)}${Number.isFinite(totalN) ? "" : " (total N undefined: overflow)"}`],
      ],
    },
  });
}
