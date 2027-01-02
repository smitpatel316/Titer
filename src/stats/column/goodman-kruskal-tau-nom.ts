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
  totalN: number;
  df: number;
  tauColGivenRow: number;
  tauRowGivenCol: number;
  margolinLightCol: number;
  margolinLightRow: number;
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

  let sumColP2 = 0;
  for (let j = 0; j < c; j++) {
    const p = colSums[j] / scaledN;
    sumColP2 += p * p;
  }
  let sumRowP2 = 0;
  for (let i = 0; i < r; i++) {
    const p = rowSums[i] / scaledN;
    sumRowP2 += p * p;
  }
  const vCol = 1 - sumColP2;
  const vRow = 1 - sumRowP2;
  if (vCol <= 1e-15 || vRow <= 1e-15) {
    return { ok: false, error: "Both row and column marginals must have at least 2 non-zero categories." };
  }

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
  const tauColGivenRow = Math.max(0, Math.min(1, (vCol - vColGivenRow) / vCol));
  const tauRowGivenCol = Math.max(0, Math.min(1, (vRow - vRowGivenCol) / vRow));
  const totalN = scaledN * maxVal;
  const df = (r - 1) * (c - 1);
  const margolinLightCol = Math.max(0, (totalN - 1) * (c - 1) * tauColGivenRow);
  const margolinLightRow = Math.max(0, (totalN - 1) * (r - 1) * tauRowGivenCol);

  return finiteOk({
    ok: true,
    rows: r, cols: c, totalN, df, tauColGivenRow, tauRowGivenCol, margolinLightCol, margolinLightRow,
    tableData: {
      columns: ["Goodman-Kruskal tau Metric", "Value", "Notes"],
      rows: [
        ["Dimensions (R x C) / df", `${String(r)} x ${String(c)} (df = ${String(df)})`, `Total N = ${totalN.toFixed(1)}`],
        ["tau(Y | X) (col predicted by row)", tauColGivenRow.toFixed(4), "Proportional reduction in Gini/allocation error"],
        ["tau(X | Y) (row predicted by col)", tauRowGivenCol.toFixed(4), "Asymmetric PRE predicting rows from columns"],
        ["Margolin-Light C(Y | X)", margolinLightCol.toFixed(4), "(N - 1)(C - 1) * tau(Y|X) ~ chi^2(df)"],
        ["Margolin-Light C(X | Y)", margolinLightRow.toFixed(4), "(N - 1)(R - 1) * tau(X|Y) ~ chi^2(df)"],
      ],
    },
  });
}
