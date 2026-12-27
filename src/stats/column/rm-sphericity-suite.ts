// Repeated-Measures One-Way ANOVA with Mauchly's W, Greenhouse-Geisser & Huynh-Feldt (Roadmap S2-48).
import { centralChiSquareCdf, centralFCdf, centralTCdf } from "../distributions";
import type { TableData } from "../../store/types";

export type RmSphericityAdjustment = "holm" | "bonferroni";

export interface RmSphericityOptions {
  conditionNames?: string[];
  alpha?: number;
  adjustment?: RmSphericityAdjustment;
}

export interface RmPairwiseRow {
  condA: string;
  condB: string;
  meanDiff: number;
  seDiff: number;
  t: number;
  rawP: number;
  adjustedP: number;
  significant: boolean;
}

export interface RmSphericityResult {
  nSubjects: number;
  kConditions: number;
  alpha: number;
  adjustment: RmSphericityAdjustment;
  conditionMeans: { name: string; mean: number }[];
  ssCondition: number;
  dfCondition: number;
  ssSubject: number;
  dfSubject: number;
  ssError: number;
  dfError: number;
  f: number;
  pUnadjusted: number;
  partialEtaSq: number;
  ggEpsilon: number;
  hfEpsilon: number;
  pGG: number;
  pHF: number;
  mauchlyW: number | null;
  mauchlyChi2: number | null;
  mauchlyDf: number | null;
  mauchlyP: number | null;
  sphericityViolated: boolean | null;
  pairwise: RmPairwiseRow[];
  table: TableData;
}

function matrixDeterminant(mat: number[][]): number {
  const n = mat.length;
  // Scale-relative pivot: an absolute threshold rejects small-scale data.
  let scale = 0;
  for (const row of mat) for (const v of row) scale = Math.max(scale, Math.abs(v));
  if (scale === 0) return 0;
  const a = mat.map((row) => row.map((v) => v / scale));
  let det = 1;
  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    let pivotAbs = Math.abs(a[i]![i]!);
    for (let r = i + 1; r < n; r++) {
      const v = Math.abs(a[r]![i]!);
      if (v > pivotAbs) {
        pivotAbs = v;
        pivotRow = r;
      }
    }
    if (pivotAbs <= 1e-14) return 0;
    if (pivotRow !== i) {
      const tmp = a[i]!;
      a[i] = a[pivotRow]!;
      a[pivotRow] = tmp;
      det = -det;
    }
    const diag = a[i]![i]!;
    det *= diag * scale;
    for (let r = i + 1; r < n; r++) {
      const factor = a[r]![i]! / diag;
      for (let c = i; c < n; c++) {
        a[r]![c] = a[r]![c]! - factor * a[i]![c]!;
      }
    }
  }
  return det;
}

function buildOrthonormalHelmert(k: number): number[][] {
  // (k - 1) x k orthonormal contrast matrix
  const H: number[][] = [];
  for (let i = 0; i < k - 1; i++) {
    const m = i + 1;
    const norm = Math.sqrt(m * (m + 1));
    const row = new Array<number>(k).fill(0);
    for (let j = 0; j < m; j++) {
      row[j] = 1 / norm;
    }
    row[m] = -m / norm;
    H.push(row);
  }
  return H;
}

function fmtP(p: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p > 0 && p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

export function runRmSphericitySuite(
  matrix: number[][],
  opts: RmSphericityOptions = {},
): RmSphericityResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const adjustment = opts.adjustment ?? "holm";

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(matrix) || matrix.length < 3) {
    return { error: "Repeated-measures ANOVA requires at least 3 subject rows." };
  }
  const n = matrix.length;
  const k = matrix[0]?.length ?? 0;
  if (k < 3) {
    return { error: "Sphericity corrections require at least 3 conditions." };
  }

  for (let i = 0; i < n; i++) {
    const row = matrix[i]!;
    if (!Array.isArray(row) || row.length !== k) {
      return { error: `Subject row ${i + 1} has ${row?.length ?? 0} values (expected ${k}).` };
    }
    for (let j = 0; j < k; j++) {
      if (!Number.isFinite(row[j])) {
        return { error: `Subject ${i + 1}, condition ${j + 1} is not a finite number.` };
      }
    }
  }

  const conditionNames =
    opts.conditionNames && opts.conditionNames.length === k
      ? opts.conditionNames
      : Array.from({ length: k }, (_, j) => `C${j + 1}`);

  // Means
  const condMeans = new Array<number>(k).fill(0);
  const subjMeans = new Array<number>(n).fill(0);
  let grandSum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) {
      const v = matrix[i]![j]!;
      condMeans[j] = condMeans[j]! + v;
      subjMeans[i] = subjMeans[i]! + v;
      grandSum += v;
    }
  }
  for (let j = 0; j < k; j++) condMeans[j] = condMeans[j]! / n;
  for (let i = 0; i < n; i++) subjMeans[i] = subjMeans[i]! / k;
  const grandMean = grandSum / (n * k);

  let ssCondition = 0;
  for (let j = 0; j < k; j++) {
    const d = condMeans[j]! - grandMean;
    ssCondition += n * d * d;
  }
  let ssSubject = 0;
  for (let i = 0; i < n; i++) {
    const d = subjMeans[i]! - grandMean;
    ssSubject += k * d * d;
  }
  let ssTotal = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k; j++) {
      const d = matrix[i]![j]! - grandMean;
      ssTotal += d * d;
    }
  }
  if (ssTotal === 0) {
    return { error: "All values are identical (zero total variance); RM-ANOVA is undefined." };
  }
  const ssError = Math.max(0, ssTotal - ssCondition - ssSubject);
  const dfCondition = k - 1;
  const dfSubject = n - 1;
  const dfError = (n - 1) * (k - 1);

  const msCondition = ssCondition / dfCondition;
  const msError = ssError / dfError;
  const f = msError > 0 ? msCondition / msError : ssCondition > 0 ? Infinity : 0;
  const pUnadjusted = Number.isFinite(f)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(f, dfCondition, dfError)))
    : 0;
  const partialEtaSq = ssCondition + ssError > 0 ? ssCondition / (ssCondition + ssError) : 0;

  // Sample covariance matrix S (k x k)
  const S: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let j1 = 0; j1 < k; j1++) {
    for (let j2 = j1; j2 < k; j2++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        sum += (matrix[i]![j1]! - condMeans[j1]!) * (matrix[i]![j2]! - condMeans[j2]!);
      }
      const cov = sum / (n - 1);
      S[j1]![j2] = cov;
      S[j2]![j1] = cov;
    }
  }

  // Double-center S -> S*
  const rowMeansS = new Array<number>(k).fill(0);
  let grandMeanS = 0;
  for (let i = 0; i < k; i++) {
    let rs = 0;
    for (let j = 0; j < k; j++) {
      rs += S[i]![j]!;
      grandMeanS += S[i]![j]!;
    }
    rowMeansS[i] = rs / k;
  }
  grandMeanS /= k * k;

  let traceSStar = 0;
  let frobSqSStar = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const sStar = S[i]![j]! - rowMeansS[i]! - rowMeansS[j]! + grandMeanS;
      if (i === j) traceSStar += sStar;
      frobSqSStar += sStar * sStar;
    }
  }

  const ggLower = 1 / (k - 1);
  let ggEpsilon = 1;
  // ε is scale-invariant; only an exactly-zero contrast covariance is spherical-degenerate.
  if (frobSqSStar > 0) {
    ggEpsilon = (traceSStar * traceSStar) / ((k - 1) * frobSqSStar);
    ggEpsilon = Math.max(ggLower, Math.min(1, ggEpsilon));
  }

  const hfDenom = (k - 1) * (n - 1 - (k - 1) * ggEpsilon);
  let hfEpsilon = 1;
  if (hfDenom > 1e-12) {
    const hfRaw = (n * (k - 1) * ggEpsilon - 2) / hfDenom;
    hfEpsilon = Math.min(1, Math.max(ggEpsilon, hfRaw));
  }

  const pGG = Number.isFinite(f)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(f, ggEpsilon * dfCondition, ggEpsilon * dfError)))
    : 0;
  const pHF = Number.isFinite(f)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(f, hfEpsilon * dfCondition, hfEpsilon * dfError)))
    : 0;

  // Mauchly's W test of sphericity (contrast covariance is nonsingular at n = k)
  let mauchlyW: number | null = null;
  let mauchlyChi2: number | null = null;
  let mauchlyDf: number | null = null;
  let mauchlyP: number | null = null;
  let sphericityViolated: boolean | null = null;

  if (n >= k) {
    const H = buildOrthonormalHelmert(k);
    const pDim = k - 1;
    // A = H S H^T
    const HS: number[][] = Array.from({ length: pDim }, () => new Array<number>(k).fill(0));
    for (let r = 0; r < pDim; r++) {
      for (let c = 0; c < k; c++) {
        let sum = 0;
        for (let m = 0; m < k; m++) sum += H[r]![m]! * S[m]![c]!;
        HS[r]![c] = sum;
      }
    }
    const A: number[][] = Array.from({ length: pDim }, () => new Array<number>(pDim).fill(0));
    let traceA = 0;
    for (let r = 0; r < pDim; r++) {
      for (let c = 0; c < pDim; c++) {
        let sum = 0;
        for (let m = 0; m < k; m++) sum += HS[r]![m]! * H[c]![m]!;
        A[r]![c] = sum;
        if (r === c) traceA += sum;
      }
    }

    const avgEig = traceA / pDim;
    if (avgEig > 0) {
      // W = det(A/avgEig): scale-free, avoids det under/overflow at tiny scales.
      const scaledA = A.map((row) => row.map((v) => v / avgEig));
      mauchlyW = Math.max(0, Math.min(1, matrixDeterminant(scaledA)));
      const dBox = 1 - (2 * pDim * pDim + pDim + 2) / (6 * pDim * (n - 1));
      mauchlyChi2 = mauchlyW > 0 ? Math.max(0, -(n - 1) * dBox * Math.log(mauchlyW)) : Infinity;
      mauchlyDf = ((k - 1) * k) / 2 - 1;
      mauchlyP = Number.isFinite(mauchlyChi2)
        ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(mauchlyChi2, mauchlyDf)))
        : 0;
      sphericityViolated = mauchlyP < alpha;
    }
  }

  // Paired t-test post-hoc comparisons
  const rawPairs: Omit<RmPairwiseRow, "adjustedP" | "significant">[] = [];
  for (let a = 0; a < k; a++) {
    for (let b = a + 1; b < k; b++) {
      const diffs = matrix.map((row) => row[a]! - row[b]!);
      const meanDiff = diffs.reduce((acc, v) => acc + v, 0) / n;
      let sse = 0;
      for (const d of diffs) {
        const dv = d - meanDiff;
        sse += dv * dv;
      }
      const seDiff = Math.sqrt(sse / (n - 1) / n);
      const t = seDiff > 0 ? meanDiff / seDiff : meanDiff === 0 ? 0 : Math.sign(meanDiff) * Infinity;
      const rawP = Number.isFinite(t)
        ? Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(t), n - 1))))
        : 0;
      rawPairs.push({
        condA: conditionNames[a]!,
        condB: conditionNames[b]!,
        meanDiff,
        seDiff,
        t,
        rawP,
      });
    }
  }

  const mPairs = rawPairs.length;
  const pairwise: RmPairwiseRow[] = rawPairs.map((p) => ({
    ...p,
    adjustedP: Math.min(1, p.rawP * mPairs),
    significant: false,
  }));

  if (adjustment === "holm") {
    const order = rawPairs.map((_, idx) => idx).sort((a, b) => rawPairs[a]!.rawP - rawPairs[b]!.rawP);
    let runningMax = 0;
    for (let rank = 0; rank < mPairs; rank++) {
      const idx = order[rank]!;
      const adj = Math.min(1, rawPairs[idx]!.rawP * (mPairs - rank));
      runningMax = Math.max(runningMax, adj);
      pairwise[idx]!.adjustedP = runningMax;
    }
  }
  for (const p of pairwise) {
    p.significant = p.adjustedP < alpha;
  }

  const table: TableData = {
    columns: ["Correction", "Epsilon (ε)", "df1", "df2", "F", "p-value", "Significant"],
    rows: [
      [
        "Unadjusted (Sphericity assumed)",
        "1.000",
        dfCondition.toFixed(2),
        dfError.toFixed(2),
        Number.isFinite(f) ? f.toFixed(2) : "∞",
        fmtP(pUnadjusted),
        pUnadjusted < alpha ? "Yes" : "No",
      ],
      [
        "Greenhouse-Geisser",
        ggEpsilon.toFixed(3),
        (ggEpsilon * dfCondition).toFixed(2),
        (ggEpsilon * dfError).toFixed(2),
        Number.isFinite(f) ? f.toFixed(2) : "∞",
        fmtP(pGG),
        pGG < alpha ? "Yes" : "No",
      ],
      [
        "Huynh-Feldt",
        hfEpsilon.toFixed(3),
        (hfEpsilon * dfCondition).toFixed(2),
        (hfEpsilon * dfError).toFixed(2),
        Number.isFinite(f) ? f.toFixed(2) : "∞",
        fmtP(pHF),
        pHF < alpha ? "Yes" : "No",
      ],
    ],
  };

  return {
    nSubjects: n,
    kConditions: k,
    alpha,
    adjustment,
    conditionMeans: conditionNames.map((name, j) => ({ name, mean: condMeans[j]! })),
    ssCondition,
    dfCondition,
    ssSubject,
    dfSubject,
    ssError,
    dfError,
    f,
    pUnadjusted,
    partialEtaSq,
    ggEpsilon,
    hfEpsilon,
    pGG,
    pHF,
    mauchlyW,
    mauchlyChi2,
    mauchlyDf,
    mauchlyP,
    sphericityViolated,
    pairwise,
    table,
  };
}
