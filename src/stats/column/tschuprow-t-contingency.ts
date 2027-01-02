// Tschuprow's T, Cramer's V, Pearson's C & Sakoda adjusted C* for R x C contingency tables (Roadmap S2-497).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseContingencyMatrixText(raw: string): Result<{ counts: number[][] }> {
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

export interface TschuprowTInput {
  counts: number[][];
}

export interface TschuprowTResult {
  rows: number;
  cols: number;
  totalN: number;
  df: number;
  chiSquare: number;
  tschuprowT: number;
  cramerV: number;
  pearsonC: number;
  sakodaCStar: number;
  tableData: TableData;
}

export function computeTschuprowT(input: TschuprowTInput): Result<TschuprowTResult> {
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

  // Scale by maxVal for overflow-free marginals & chi-square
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
  for (let i = 0; i < r; i++) if (rowSums[i] <= 0) return { ok: false, error: `Row ${i + 1} has zero total; remove empty rows.` };
  for (let j = 0; j < c; j++) if (colSums[j] <= 0) return { ok: false, error: `Column ${j + 1} has zero total; remove empty columns.` };

  let chiScaled = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      const o = counts[i][j] / maxVal;
      const e = (rowSums[i] * colSums[j]) / scaledN;
      const d = o - e;
      chiScaled += (d * d) / e;
    }
  }
  const phi2 = chiScaled / scaledN;
  const totalN = scaledN * maxVal;
  const chiSquare = chiScaled * maxVal;
  const df = (r - 1) * (c - 1);
  const kMin = Math.min(r, c);
  const tschuprowT = Math.sqrt(phi2 / Math.sqrt((r - 1) * (c - 1)));
  const cramerV = Math.sqrt(phi2 / (kMin - 1));
  const pearsonC = Math.sqrt(phi2 / (1 + phi2));
  const sakodaCStar = pearsonC / Math.sqrt((kMin - 1) / kMin);

  return finiteOk({
    ok: true,
    rows: r,
    cols: c,
    totalN,
    df,
    chiSquare,
    tschuprowT,
    cramerV,
    pearsonC,
    sakodaCStar,
    tableData: {
      columns: ["Tschuprow / Sakoda Contingency Metric", "Value", "Notes"],
      rows: [
        ["Dimensions (R x C) / df", `${String(r)} x ${String(c)} (df = ${String(df)})`, `Total N = ${totalN.toFixed(1)}`],
        ["Pearson chi-square", chiSquare.toFixed(4), "Sum (O - E)^2 / E"],
        ["Tschuprow's T", tschuprowT.toFixed(4), "sqrt(phi^2 / sqrt((R-1)(C-1))); <= Cramer's V"],
        ["Cramer's V", cramerV.toFixed(4), "sqrt(phi^2 / (min(R,C) - 1))"],
        ["Pearson contingency C", pearsonC.toFixed(4), "sqrt(chi^2 / (chi^2 + N))"],
        ["Sakoda adjusted C*", sakodaCStar.toFixed(4), "C / sqrt((k - 1)/k), k = min(R, C)"],
      ],
    },
  });
}
