// Compositional Data Analysis: CLR Transform, Diversity & Aitchison Distance (Roadmap S2-92).
import type { TableData } from "../../store/types";

export interface CompositionalSuccess {
  ok: true;
  nSamples: number;
  nParts: number;
  partNames: string[];
  sampleNames: string[];
  zerosReplaced: number;
  closedRows: number[][];
  clrMatrix: number[][];
  shannon: number[];
  simpson: number[];
  pielou: number[];
  aitchisonMatrix: number[][];
  meanAitchison: number;
  maxAitchison: number;
  tableData: TableData;
}

export interface CompositionalError {
  ok: false;
  error: string;
}

export type CompositionalResult = CompositionalSuccess | CompositionalError;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseCompositionalTable(
  text: string,
): { ok: true; matrix: number[][]; partNames: string[]; sampleNames: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 compositional samples." };
  }

  let start = 0;
  let partNames: string[] = [];
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.some((t) => parseStrictFinite(t) === null)) {
    partNames = first;
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 2) {
    return { ok: false, error: "Enter at least 2 numeric sample rows." };
  }

  const firstData = dataLines[0].split(/[,\t;\s]+/);
  const hasRowLabels = parseStrictFinite(firstData[0]) === null;
  const colsExpected = firstData.length;
  const nParts = hasRowLabels ? colsExpected - 1 : colsExpected;
  if (nParts < 2) {
    return { ok: false, error: "Each sample must contain at least 2 numeric parts." };
  }

  const matrix: number[][] = [];
  const sampleNames: string[] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const tokens = dataLines[r].split(/[,\t;\s]+/);
    if (tokens.length !== colsExpected) {
      return { ok: false, error: `Row ${r + 1} expected ${colsExpected} columns, got ${tokens.length}.` };
    }
    const label = hasRowLabels ? tokens[0] : `S${r + 1}`;
    const vals: number[] = [];
    for (let c = hasRowLabels ? 1 : 0; c < tokens.length; c++) {
      const v = parseStrictFinite(tokens[c]);
      if (v === null || v < 0) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} must be a non-negative number.` };
      }
      vals.push(v);
    }
    sampleNames.push(label);
    matrix.push(vals);
  }

  if (partNames.length === colsExpected && hasRowLabels) {
    partNames = partNames.slice(1);
  } else if (partNames.length !== 0 && partNames.length !== nParts) {
    return {
      ok: false,
      error: `Header has ${partNames.length} names but data rows have ${nParts} parts; fix the header instead of silently renaming parts.`,
    };
  } else if (partNames.length === 0) {
    partNames = Array.from({ length: nParts }, (_, j) => `P${j + 1}`);
  }

  return { ok: true, matrix, partNames, sampleNames };
}

export function analyzeCompositionalClr(input: {
  matrix: number[][];
  partNames?: string[];
  sampleNames?: string[];
  pseudocount?: number;
}): CompositionalResult {
  const { matrix, pseudocount = 0.5 } = input;
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { ok: false, error: "Provide at least 2 samples." };
  }
  if (!Number.isFinite(pseudocount) || pseudocount <= 0) {
    return { ok: false, error: "Pseudocount must be a positive finite number." };
  }

  const nSamples = matrix.length;
  const nParts = matrix[0]?.length ?? 0;
  if (nParts < 2) {
    return { ok: false, error: "Provide at least 2 parts (columns) per sample." };
  }
  const partNames =
    input.partNames && input.partNames.length === nParts
      ? input.partNames
      : Array.from({ length: nParts }, (_, j) => `P${j + 1}`);
  const sampleNames =
    input.sampleNames && input.sampleNames.length === nSamples
      ? input.sampleNames
      : Array.from({ length: nSamples }, (_, i) => `S${i + 1}`);

  let zerosReplaced = 0;
  const closedRows: number[][] = [];
  const clrMatrix: number[][] = [];
  const shannon: number[] = [];
  const simpson: number[] = [];
  const pielou: number[] = [];
  const logD = Math.log(nParts);

  for (let i = 0; i < nSamples; i++) {
    const row = matrix[i];
    if (!Array.isArray(row) || row.length !== nParts) {
      return { ok: false, error: `Row ${i + 1} expected ${nParts} parts.` };
    }
    let rowMax = 0;
    for (let j = 0; j < nParts; j++) {
      const v = row[j];
      if (!Number.isFinite(v) || v < 0) {
        return { ok: false, error: `Sample ${sampleNames[i]}, part ${partNames[j]} must be non-negative finite.` };
      }
      if (v > rowMax) rowMax = v;
    }
    if (rowMax <= 0) {
      return { ok: false, error: `Sample ${sampleNames[i]} sums to zero.` };
    }
    // Scale by the max part before summing: huge parts (1e308) would
    // overflow the raw row sum to Infinity and close to all-zero.

    // Close first, then replace zeros relative to the smallest positive
    // part (pseudocount x that part). An absolute pseudocount added before
    // closure breaks scale invariance: [0, 0.001, 0.001] and [0, 1000, 1000]
    // are the same composition but got closed zero shares of 99.6% vs 0.025%.
    const scaledSum = row.reduce((a, v) => a + v / rowMax, 0);
    const rawClosed = row.map((v) => v / rowMax / scaledSum);
    const minPositive = Math.min(...rawClosed.filter((p) => p > 0));
    const replaced = rawClosed.map((p) => {
      if (p === 0) {
        zerosReplaced++;
        // Floor at the smallest subnormal: pseudocount * minPositive
        // underflows to 0 when minPositive is subnormal, which would
        // make log(0) = -Infinity and the CLR row NaN.
        return Math.max(pseudocount * minPositive, Number.MIN_VALUE);
      }
      return p;
    });
    const replacedSum = replaced.reduce((a, b) => a + b, 0);
    const closed = replaced.map((v) => v / replacedSum);
    const logs = closed.map((p) => Math.log(p));
    const meanLog = logs.reduce((a, b) => a + b, 0) / nParts;
    const clr = logs.map((l) => l - meanLog);

    // Diversity indices describe the observed composition, so they use the
    // original closed row (zero parts contribute 0), not the replaced row.
    let h = 0;
    let sumP2 = 0;
    for (let j = 0; j < nParts; j++) {
      const p = rawClosed[j];
      if (p > 0) h -= p * Math.log(p);
      sumP2 += p * p;
    }

    closedRows.push(closed);
    clrMatrix.push(clr);
    shannon.push(h);
    simpson.push(1 - sumP2);
    pielou.push(logD > 0 ? h / logD : 1);
  }

  // Pairwise Aitchison distance = Euclidean distance on CLR vectors
  const aitchisonMatrix = Array.from({ length: nSamples }, () => new Array<number>(nSamples).fill(0));
  let sumDist = 0;
  let pairCount = 0;
  let maxAitchison = 0;
  for (let i = 0; i < nSamples; i++) {
    for (let k = i + 1; k < nSamples; k++) {
      let sq = 0;
      for (let j = 0; j < nParts; j++) {
        const d = clrMatrix[i][j] - clrMatrix[k][j];
        sq += d * d;
      }
      const dist = Math.sqrt(sq);
      aitchisonMatrix[i][k] = dist;
      aitchisonMatrix[k][i] = dist;
      sumDist += dist;
      pairCount++;
      if (dist > maxAitchison) maxAitchison = dist;
    }
  }
  const meanAitchison = pairCount > 0 ? sumDist / pairCount : 0;

  const tableData: TableData = {
    columns: ["Sample", "Shannon H'", "Simpson 1−D", "Pielou J'", ...partNames.map((p) => `CLR(${p})`)],
    rows: sampleNames.map((name, i) => [
      name,
      shannon[i].toFixed(4),
      simpson[i].toFixed(4),
      pielou[i].toFixed(4),
      ...clrMatrix[i].map((v) => v.toFixed(4)),
    ]),
  };

  return {
    ok: true,
    nSamples,
    nParts,
    partNames,
    sampleNames,
    zerosReplaced,
    closedRows,
    clrMatrix,
    shannon,
    simpson,
    pielou,
    aitchisonMatrix,
    meanAitchison,
    maxAitchison,
    tableData,
  };
}
