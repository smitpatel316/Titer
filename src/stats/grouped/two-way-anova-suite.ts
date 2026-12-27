// Two-Way Balanced / Unbalanced ANOVA & Interaction Suite — Type III SS (Roadmap S2-43).
// Clean-room cell-means contrast formulation: SS(H) = (L μ)^T (L D^-1 L^T)^-1 (L μ).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface TwoWayCellInput {
  factorA: string;
  factorB: string;
  values: number[];
}

export interface TwoWayAnovaOptions {
  factorAName?: string;
  factorBName?: string;
  alpha?: number;
}

export interface TwoWayEffectRow {
  source: string;
  ss: number;
  df: number;
  ms: number;
  f: number;
  pValue: number;
  partialEtaSq: number;
  significant: boolean;
}

export interface TwoWayCellSummary {
  factorA: string;
  factorB: string;
  n: number;
  mean: number;
  sd: number | null;
}

export interface TwoWayMarginalMean {
  factor: string;
  level: string;
  lsMean: number;
  se: number;
}

export interface SimpleMainEffectRow {
  atFactorA: string;
  atFactorB?: string;
  ss: number;
  df: number;
  ms: number;
  f: number;
  pValue: number;
  significant: boolean;
}

export interface TwoWayAnovaResult {
  factorAName: string;
  factorBName: string;
  levelsA: string[];
  levelsB: string[];
  balanced: boolean;
  alpha: number;
  totalN: number;
  factorA: TwoWayEffectRow;
  factorB: TwoWayEffectRow;
  interaction: TwoWayEffectRow;
  errorSs: number;
  errorDf: number;
  errorMs: number;
  totalSs: number;
  totalDf: number;
  interactionPresent: boolean;
  cellSummaries: TwoWayCellSummary[];
  simpleEffectsBWithinA: SimpleMainEffectRow[];
  simpleEffectsAWithinB: SimpleMainEffectRow[];
  marginalMeans: TwoWayMarginalMean[];
  notes: string[];
  table: TableData;
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const m = rhs.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]!]);

  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    let pivotVal = Math.abs(aug[col]![col]!);
    for (let r = col + 1; r < m; r++) {
      const cand = Math.abs(aug[r]![col]!);
      if (cand > pivotVal) {
        pivotVal = cand;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(pivotVal) || pivotVal <= 1e-14) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = tmp;
    }
    const diag = aug[col]![col]!;
    for (let c = col; c <= m; c++) {
      aug[col]![c] = aug[col]![c]! / diag;
    }
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      for (let c = col; c <= m; c++) {
        aug[r]![c] = aug[r]![c]! - factor * aug[col]![c]!;
      }
    }
  }
  return aug.map((row) => row[m]!);
}

function computeContrastSs(L: number[][], means: number[], invN: number[]): number | null {
  const q = L.length;
  const k = means.length;
  const lmu = new Array<number>(q).fill(0);
  for (let r = 0; r < q; r++) {
    let sum = 0;
    for (let c = 0; c < k; c++) {
      sum += L[r]![c]! * means[c]!;
    }
    lmu[r] = sum;
  }

  const ldlt: number[][] = Array.from({ length: q }, () => new Array<number>(q).fill(0));
  for (let r1 = 0; r1 < q; r1++) {
    for (let r2 = r1; r2 < q; r2++) {
      let sum = 0;
      for (let c = 0; c < k; c++) {
        sum += L[r1]![c]! * invN[c]! * L[r2]![c]!;
      }
      ldlt[r1]![r2] = sum;
      ldlt[r2]![r1] = sum;
    }
  }

  const u = solveLinearSystem(ldlt, lmu);
  if (!u) return null;

  let ss = 0;
  for (let r = 0; r < q; r++) {
    ss += lmu[r]! * u[r]!;
  }
  return Math.max(0, ss);
}

function makeEffectRow(
  source: string,
  ss: number,
  df: number,
  msError: number,
  ssError: number,
  dfError: number,
  alpha: number,
): TwoWayEffectRow {
  const ms = df > 0 ? ss / df : 0;
  const f = msError > 0 ? ms / msError : ss > 0 ? Infinity : 0;
  const pValue = Number.isFinite(f) ? Math.max(0, Math.min(1, 1 - centralFCdf(f, df, dfError))) : 0;
  const partialEtaSq = ss + ssError > 0 ? ss / (ss + ssError) : 0;
  return {
    source,
    ss,
    df,
    ms,
    f,
    pValue,
    partialEtaSq,
    significant: pValue < alpha,
  };
}

function fmt(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return "∞";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(digits);
}
function fmtP(v: number): string {
  if (!Number.isFinite(v)) return "—";
  return v < 0.0001 ? "<0.0001" : v.toFixed(4);
}

export function runTwoWayAnovaSuite(
  cells: TwoWayCellInput[],
  opts: TwoWayAnovaOptions = {},
): TwoWayAnovaResult | { error: string } {
  const factorAName = opts.factorAName?.trim() || "Factor A";
  const factorBName = opts.factorBName?.trim() || "Factor B";
  const alpha = opts.alpha ?? 0.05;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Significance level alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(cells) || cells.length === 0) {
    return { error: "Provide at least four cells (2×2 factorial design)." };
  }

  const levelsA: string[] = [];
  const levelsB: string[] = [];
  const cellMap = new Map<string, number[]>();

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]!;
    const a = c.factorA.trim();
    const b = c.factorB.trim();
    if (!a || !b) {
      return { error: `Cell ${i + 1} is missing a factor label.` };
    }
    if (!Array.isArray(c.values) || c.values.length === 0) {
      return { error: `Cell (${a}, ${b}) has no observations.` };
    }
    for (const v of c.values) {
      if (!Number.isFinite(v)) {
        return { error: `Cell (${a}, ${b}) contains a non-finite value.` };
      }
    }
    if (!levelsA.includes(a)) levelsA.push(a);
    if (!levelsB.includes(b)) levelsB.push(b);
    const key = JSON.stringify([a, b]);
    const existing = cellMap.get(key);
    if (existing) {
      existing.push(...c.values);
    } else {
      cellMap.set(key, [...c.values]);
    }
  }

  const aCount = levelsA.length;
  const bCount = levelsB.length;
  if (aCount < 2 || bCount < 2) {
    return { error: "Need at least 2 distinct levels for both Factor A and Factor B." };
  }

  const k = aCount * bCount;
  const means: number[] = [];
  const ns: number[] = [];
  const invN: number[] = [];
  const cellSummaries: TwoWayCellSummary[] = [];
  let totalN = 0;
  let grandSum = 0;
  let errorSs = 0;

  for (let i = 0; i < aCount; i++) {
    for (let j = 0; j < bCount; j++) {
      const a = levelsA[i]!;
      const b = levelsB[j]!;
      const vals = cellMap.get(JSON.stringify([a, b]));
      if (!vals || vals.length === 0) {
        return { error: `Missing cell (${a}, ${b}); all factor combinations must be present.` };
      }
      const n = vals.length;
      const sum = vals.reduce((acc, v) => acc + v, 0);
      const mean = sum / n;
      let cellSs = 0;
      for (const v of vals) {
        const d = v - mean;
        cellSs += d * d;
      }
      const sd = n > 1 ? Math.sqrt(cellSs / (n - 1)) : null;

      means.push(mean);
      ns.push(n);
      invN.push(1 / n);
      totalN += n;
      grandSum += sum;
      errorSs += cellSs;
      cellSummaries.push({ factorA: a, factorB: b, n, mean, sd });
    }
  }

  const errorDf = totalN - k;
  if (errorDf < 1) {
    return { error: "Need at least one replicate beyond 1 per cell (residual df >= 1)." };
  }

  const grandMean = grandSum / totalN;
  let totalSs = 0;
  for (const vals of cellMap.values()) {
    for (const v of vals) {
      const d = v - grandMean;
      totalSs += d * d;
    }
  }

  const balanced = ns.every((n) => n === ns[0]);
  const errorMs = errorSs / errorDf;

  // Type III contrast matrices over the full cell-means vector μ (row-major: i * bCount + j)
  const L_A: number[][] = [];
  for (let i = 0; i < aCount - 1; i++) {
    const row = new Array<number>(k).fill(0);
    for (let j = 0; j < bCount; j++) {
      row[i * bCount + j] = 1 / bCount;
      row[(aCount - 1) * bCount + j] = -1 / bCount;
    }
    L_A.push(row);
  }

  const L_B: number[][] = [];
  for (let j = 0; j < bCount - 1; j++) {
    const row = new Array<number>(k).fill(0);
    for (let i = 0; i < aCount; i++) {
      row[i * bCount + j] = 1 / aCount;
      row[i * bCount + (bCount - 1)] = -1 / aCount;
    }
    L_B.push(row);
  }

  const L_AB: number[][] = [];
  for (let i = 0; i < aCount - 1; i++) {
    for (let j = 0; j < bCount - 1; j++) {
      const row = new Array<number>(k).fill(0);
      row[i * bCount + j] = 1;
      row[i * bCount + (bCount - 1)] = -1;
      row[(aCount - 1) * bCount + j] = -1;
      row[(aCount - 1) * bCount + (bCount - 1)] = 1;
      L_AB.push(row);
    }
  }

  const ssA = computeContrastSs(L_A, means, invN);
  const ssB = computeContrastSs(L_B, means, invN);
  const ssAB = computeContrastSs(L_AB, means, invN);

  if (ssA === null || ssB === null || ssAB === null) {
    return { error: "Design contrast matrix is singular and cannot be solved." };
  }

  const factorA = makeEffectRow(factorAName, ssA, aCount - 1, errorMs, errorSs, errorDf, alpha);
  const factorB = makeEffectRow(factorBName, ssB, bCount - 1, errorMs, errorSs, errorDf, alpha);
  const interaction = makeEffectRow(
    `${factorAName} × ${factorBName}`,
    ssAB,
    (aCount - 1) * (bCount - 1),
    errorMs,
    errorSs,
    errorDf,
    alpha,
  );

  // Simple main effects of Factor B within each level of Factor A against pooled error MS
  const simpleEffectsBWithinA: SimpleMainEffectRow[] = [];
  for (let i = 0; i < aCount; i++) {
    let nA = 0;
    let sumA = 0;
    for (let j = 0; j < bCount; j++) {
      const idx = i * bCount + j;
      nA += ns[idx]!;
      sumA += ns[idx]! * means[idx]!;
    }
    const meanA = sumA / nA;
    let ssSimple = 0;
    for (let j = 0; j < bCount; j++) {
      const idx = i * bCount + j;
      const d = means[idx]! - meanA;
      ssSimple += ns[idx]! * d * d;
    }
    const dfSimple = bCount - 1;
    const msSimple = ssSimple / dfSimple;
    const fSimple = errorMs > 0 ? msSimple / errorMs : ssSimple > 0 ? Infinity : 0;
    const pSimple = Number.isFinite(fSimple)
      ? Math.max(0, Math.min(1, 1 - centralFCdf(fSimple, dfSimple, errorDf)))
      : 0;
    simpleEffectsBWithinA.push({
      atFactorA: levelsA[i]!,
      ss: ssSimple,
      df: dfSimple,
      ms: msSimple,
      f: fSimple,
      pValue: pSimple,
      significant: pSimple < alpha,
    });
  }

  // Simple main effects of Factor A within each level of Factor B (C10).
  const simpleEffectsAWithinB: SimpleMainEffectRow[] = [];
  for (let j = 0; j < bCount; j++) {
    let nB = 0;
    let sumB = 0;
    for (let i = 0; i < aCount; i++) {
      const idx = i * bCount + j;
      nB += ns[idx]!;
      sumB += ns[idx]! * means[idx]!;
    }
    const meanB = sumB / nB;
    let ssSimple = 0;
    for (let i = 0; i < aCount; i++) {
      const idx = i * bCount + j;
      const d = means[idx]! - meanB;
      ssSimple += ns[idx]! * d * d;
    }
    const dfSimple = aCount - 1;
    const msSimple = ssSimple / dfSimple;
    const fSimple = errorMs > 0 ? msSimple / errorMs : ssSimple > 0 ? Infinity : 0;
    const pSimple = Number.isFinite(fSimple)
      ? Math.max(0, Math.min(1, 1 - centralFCdf(fSimple, dfSimple, errorDf)))
      : 0;
    simpleEffectsAWithinB.push({
      atFactorA: levelsB[j]!,
      atFactorB: levelsB[j]!,
      ss: ssSimple,
      df: dfSimple,
      ms: msSimple,
      f: fSimple,
      pValue: pSimple,
      significant: pSimple < alpha,
    });
  }

  // Unweighted (LS) marginal means with SEs from the pooled error MS.
  const marginalMeans: TwoWayMarginalMean[] = [];
  for (let i = 0; i < aCount; i++) {
    let sum = 0;
    let invSum = 0;
    for (let j = 0; j < bCount; j++) {
      const idx = i * bCount + j;
      sum += means[idx]!;
      invSum += invN[idx]!;
    }
    marginalMeans.push({
      factor: factorAName,
      level: levelsA[i]!,
      lsMean: sum / bCount,
      se: Math.sqrt((errorMs * invSum) / (bCount * bCount)),
    });
  }
  for (let j = 0; j < bCount; j++) {
    let sum = 0;
    let invSum = 0;
    for (let i = 0; i < aCount; i++) {
      const idx = i * bCount + j;
      sum += means[idx]!;
      invSum += invN[idx]!;
    }
    marginalMeans.push({
      factor: factorBName,
      level: levelsB[j]!,
      lsMean: sum / aCount,
      se: Math.sqrt((errorMs * invSum) / (aCount * aCount)),
    });
  }

  const notes: string[] = [
    "Simple effects are unadjusted for multiplicity; interpret them primarily when the interaction is significant.",
  ];
  if (!balanced) {
    notes.push("Unbalanced design: Type III sums of squares do not sum to the total SS.");
  }

  const totalDf = totalN - 1;
  const table: TableData = {
    columns: ["Source", "SS (Type III)", "df", "MS", "F", "p-value", "Partial η²"],
    rows: [factorA, factorB, interaction]
      .map((e) => [e.source, fmt(e.ss), String(e.df), fmt(e.ms), fmt(e.f, 2), fmtP(e.pValue), fmt(e.partialEtaSq, 3)])
      .concat(
        balanced
          ? [
              ["Residual", fmt(errorSs), String(errorDf), fmt(errorMs), "—", "—", "—"],
              ["Total", fmt(totalSs), String(totalDf), "—", "—", "—", "—"],
            ]
          : [
              ["Residual", fmt(errorSs), String(errorDf), fmt(errorMs), "—", "—", "—"],
              ["Note: Type III SS do not sum to total (unbalanced)", "—", "—", "—", "—", "—", "—"],
            ],
      ),
  };

  return {
    factorAName,
    factorBName,
    levelsA,
    levelsB,
    balanced,
    alpha,
    totalN,
    factorA,
    factorB,
    interaction,
    errorSs,
    errorDf,
    errorMs,
    totalSs,
    totalDf,
    interactionPresent: interaction.significant,
    cellSummaries,
    simpleEffectsBWithinA,
    simpleEffectsAWithinB,
    marginalMeans,
    notes,
    table,
  };
}
