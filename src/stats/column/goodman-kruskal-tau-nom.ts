// Goodman & Kruskal (1954) tau proportional-reduction-in-error nominal association & Margolin-Light C (Roadmap S2-505).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseGkTauMatrixText(raw: string): Result<{ counts: number[][] }> {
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

export interface GoodmanKruskalTauInput {
  counts: number[][];
}

export interface GoodmanKruskalTauResult {
  rows: number;
  cols: number;
  totalN: number | null;
  df: number;
  tauColGivenRow: number | null;
  tauRowGivenCol: number | null;
  margolinLightCol: number | null;
  margolinLightRow: number | null;
  tableData: TableData;
}

export function computeGoodmanKruskalTau(input: GoodmanKruskalTauInput): Result<GoodmanKruskalTauResult> {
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

  // Sweep210: a degenerate marginal (single non-zero category) makes
  // only the tau predicting that margin undefined; the other direction
  // is still computable ([[10,10],[0,0]]: tau(col|row)=0, tau(row|col)
  // undefined). Degeneracy is decided by exact non-zero category count,
  // not an absolute 1e-15 threshold that rejected near-degenerate
  // tables. Variation v = 1 - sum p^2 is computed as sum p*(1-p) with
  // 1-p from the complementary scaled sum to avoid cancellation.
  const colNonZero = colSums.filter((v) => v > 0).length;
  const rowNonZero = rowSums.filter((v) => v > 0).length;
  let vCol = 0;
  for (let j = 0; j < c; j++) vCol += (colSums[j] / scaledN) * ((scaledN - colSums[j]) / scaledN);
  let vRow = 0;
  for (let i = 0; i < r; i++) vRow += (rowSums[i] / scaledN) * ((scaledN - rowSums[i]) / scaledN);

  let sumCondCol = 0;
  let sumCondRow = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      const s = counts[i][j] / maxVal;
      if (rowSums[i] > 0) sumCondCol += (s * s) / rowSums[i];
      if (colSums[j] > 0) sumCondRow += (s * s) / colSums[j];
    }
  }
  const vColGivenRow = 1 - sumCondCol / scaledN;
  const vRowGivenCol = 1 - sumCondRow / scaledN;
  const tauColGivenRow = colNonZero < 2 || vCol === 0
    ? null
    : Math.max(0, Math.min(1, (vCol - vColGivenRow) / vCol));
  const tauRowGivenCol = rowNonZero < 2 || vRow === 0
    ? null
    : Math.max(0, Math.min(1, (vRow - vRowGivenCol) / vRow));
  const totalNRaw = scaledN * maxVal;
  const totalN = Number.isFinite(totalNRaw) ? totalNRaw : null;
  const df = (r - 1) * (c - 1);
  const margolin = (tau: number | null, cats: number) => {
    if (tau === null || totalN === null) return null;
    const v = Math.max(0, (totalN - 1) * (cats - 1) * tau);
    return Number.isFinite(v) ? v : null;
  };
  const margolinLightCol = margolin(tauColGivenRow, c);
  const margolinLightRow = margolin(tauRowGivenCol, r);

  return finiteOk({
    ok: true,
    rows: r, cols: c, totalN, df, tauColGivenRow, tauRowGivenCol, margolinLightCol, margolinLightRow,
    tableData: {
      columns: ["Goodman-Kruskal tau Metric", "Value", "Notes"],
      rows: [
        ["Dimensions (R x C) / df", `${String(r)} x ${String(c)} (df = ${String(df)})`, totalN === null ? "Total N undefined (overflow)" : `Total N = ${totalN.toFixed(1)}`],
        ["tau(Y | X) (col predicted by row)", tauColGivenRow === null ? "undefined (single non-zero column category)" : tauColGivenRow.toFixed(4), "Proportional reduction in Gini/allocation error"],
        ["tau(X | Y) (row predicted by col)", tauRowGivenCol === null ? "undefined (single non-zero row category)" : tauRowGivenCol.toFixed(4), "Asymmetric PRE predicting rows from columns"],
        ["Margolin-Light C(Y | X)", margolinLightCol === null ? "undefined" : margolinLightCol.toFixed(4), "(N - 1)(C - 1) * tau(Y|X) ~ chi^2(df)"],
        ["Margolin-Light C(X | Y)", margolinLightRow === null ? "undefined" : margolinLightRow.toFixed(4), "(N - 1)(R - 1) * tau(X|Y) ~ chi^2(df)"],
      ],
    },
  });
}
