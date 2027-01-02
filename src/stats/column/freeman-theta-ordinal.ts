// Freeman (1965) theta nominal-by-ordinal association coefficient (Roadmap S2-499).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Sweep210: reject hex/binary/octal tokens Number() would silently parse ("0x10" -> 16).
const strictNum = (t: string): number => (/^[+-]?0[xXbBoO]/.test(t.trim()) ? NaN : Number(t));


export function parseFreemanMatrixText(raw: string): Result<{ counts: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Enter at least 2 nominal group rows (columns = ordered levels)." };
  if (lines.length > 50) return { ok: false, error: "At most 50 nominal rows supported." };
  const counts: number[][] = [];
  let cols = 0;
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 2) return { ok: false, error: `Row ${i + 1} must have at least 2 ordered columns.` };
    if (i === 0) cols = tokens.length;
    else if (tokens.length !== cols) return { ok: false, error: `Row ${i + 1} has ${tokens.length} columns; expected ${cols}.` };
    if (tokens.length > 50) return { ok: false, error: "At most 50 ordered columns supported." };
    const row = tokens.map(strictNum);
    if (!row.every((v) => Number.isInteger(v) && v >= 0)) return { ok: false, error: `Row ${i + 1} must contain integer counts >= 0.` };
    counts.push(row);
  }
  return { ok: true, counts };
}

export interface FreemanThetaInput {
  counts: number[][];
}

export interface FreemanThetaResult {
  nominalGroups: number;
  ordinalLevels: number;
  totalN: number;
  betweenGroupPairs: number;
  sumAbsDiffPairs: number;
  freemanTheta: number;
  tableData: TableData;
}

export function computeFreemanTheta(input: FreemanThetaInput): Result<FreemanThetaResult> {
  const { counts } = input;
  if (!Array.isArray(counts) || counts.length < 2 || counts.length > 50) {
    return { ok: false, error: "counts must be an R x C matrix with R in 2..50." };
  }
  const r = counts.length;
  const c = Array.isArray(counts[0]) ? counts[0].length : 0;
  if (c < 2 || c > 50) return { ok: false, error: "counts must have C in 2..50 ordered columns." };

  let maxVal = 0;
  for (let i = 0; i < r; i++) {
    const row = counts[i];
    if (!Array.isArray(row) || row.length !== c) return { ok: false, error: `Row ${i + 1} length mismatch; expected ${c}.` };
    for (let j = 0; j < c; j++) {
      const v = row[j];
      if (!Number.isInteger(v) || v < 0) return { ok: false, error: "All table counts must be integers >= 0." };
      if (v > maxVal) maxVal = v;
    }
  }
  if (maxVal === 0) return { ok: false, error: "Table total count N must be > 0." };

  // Scale counts by maxVal to prevent overflow on large counts
  const scaled: number[][] = [];
  const rowSums: number[] = [];
  let scaledN = 0;
  let nonZeroRows = 0;
  for (let i = 0; i < r; i++) {
    const sRow: number[] = [];
    let rs = 0;
    for (let j = 0; j < c; j++) {
      const sv = counts[i][j] / maxVal;
      sRow.push(sv);
      rs += sv;
    }
    scaled.push(sRow);
    rowSums.push(rs);
    scaledN += rs;
    if (rs > 0) nonZeroRows++;
  }
  if (nonZeroRows < 2) return { ok: false, error: "At least 2 nominal groups must have non-zero counts." };

  let t2Scaled = 0;
  let dScaled = 0;
  for (let i = 0; i < r; i++) {
    for (let j = i + 1; j < r; j++) {
      t2Scaled += rowSums[i] * rowSums[j];
      let bBelow = 0;
      let aAbove = 0;
      for (let colA = 0; colA < c; colA++) {
        for (let colB = colA + 1; colB < c; colB++) {
          bBelow += scaled[i][colA] * scaled[j][colB];
          aAbove += scaled[i][colB] * scaled[j][colA];
        }
      }
      dScaled += Math.abs(bBelow - aAbove);
    }
  }
  if (t2Scaled <= 0) return { ok: false, error: "No between-group pairs available." };
  const freemanTheta = dScaled / t2Scaled;
  const totalN = scaledN * maxVal;
  const betweenGroupPairs = t2Scaled * maxVal * maxVal;
  const sumAbsDiffPairs = dScaled * maxVal * maxVal;

  return finiteOk({
    ok: true,
    nominalGroups: r,
    ordinalLevels: c,
    totalN,
    betweenGroupPairs,
    sumAbsDiffPairs,
    freemanTheta,
    tableData: {
      columns: ["Freeman theta Association Metric", "Value", "Notes"],
      rows: [
        ["Nominal groups (R) x Ordinal levels (C)", `${String(r)} x ${String(c)}`, `Total N = ${totalN.toFixed(1)}`],
        ["Between-group pairs (T_2)", betweenGroupPairs.toFixed(1), "Sum_{i<j} n_i * n_j"],
        ["Sum |B_ij - A_ij|", sumAbsDiffPairs.toFixed(1), "Net directional ordering across nominal pairs"],
        ["Freeman's theta", freemanTheta.toFixed(4), "In [0, 1]; invariant to row permutation and column reversal"],
      ],
    },
  });
}
