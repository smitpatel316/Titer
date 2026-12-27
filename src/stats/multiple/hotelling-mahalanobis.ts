// Hotelling's Two-Sample T², Fisher LDA Weights & Mahalanobis Outlier Suite (Roadmap S2-50).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface HotellingOptions {
  featureNames?: string[];
  alpha?: number;
  outlierAlpha?: number;
}

export interface HotellingFeatureRow {
  feature: string;
  meanA: number;
  meanB: number;
  diff: number;
  pooledSd: number;
  cohensD: number;
  /** Unit-normalized Fisher LDA weight (direction only). */
  ldaWeight: number;
  /** Raw discriminant coefficient w = S_p⁻¹d. */
  ldaWeightRaw: number;
}

export interface MahalanobisSampleRow {
  group: "A" | "B";
  index: number;
  d2: number;
  pOutlier: number;
  isOutlier: boolean;
}

export interface HotellingResult {
  nA: number;
  nB: number;
  pFeatures: number;
  alpha: number;
  outlierAlpha: number;
  mahalanobisD2: number;
  mahalanobisD: number;
  tSquared: number;
  f: number;
  df1: number;
  df2: number;
  pValue: number;
  significant: boolean;
  features: HotellingFeatureRow[];
  samples: MahalanobisSampleRow[];
  outlierCount: number;
  table: TableData;
}

function invertMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  // Equilibrate by the largest diagonal so the pivot threshold is
  // scale-relative (features ~1e-7 are perfectly conditioned, not singular).
  let scale = 0;
  for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(mat[i]![i]!));
  if (scale === 0) return null;
  const aug = mat.map((row, i) => [
    ...row.map((v) => v / scale),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const cand = Math.abs(aug[r]![col]!);
      if (cand > pivotAbs) {
        pivotAbs = cand;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(pivotAbs) || pivotAbs <= 1e-12) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = tmp;
    }
    const diag = aug[col]![col]!;
    for (let c = 0; c < 2 * n; c++) {
      aug[col]![c] = aug[col]![c]! / diag;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      for (let c = 0; c < 2 * n; c++) {
        aug[r]![c] = aug[r]![c]! - factor * aug[col]![c]!;
      }
    }
  }
  return aug.map((row) => row.slice(n).map((v) => v / scale));
}

function colMeans(mat: number[][], p: number): number[] {
  const means = new Array<number>(p).fill(0);
  for (const row of mat) {
    for (let j = 0; j < p; j++) means[j] = means[j]! + row[j]!;
  }
  for (let j = 0; j < p; j++) means[j] = means[j]! / mat.length;
  return means;
}

function quadForm(vec: number[], mat: number[][]): number {
  let total = 0;
  for (let i = 0; i < vec.length; i++) {
    let rowSum = 0;
    for (let j = 0; j < vec.length; j++) {
      rowSum += mat[i]![j]! * vec[j]!;
    }
    total += vec[i]! * rowSum;
  }
  return Math.max(0, total);
}

export function runHotellingMahalanobis(
  groupA: number[][],
  groupB: number[][],
  opts: HotellingOptions = {},
): HotellingResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const outlierAlpha = opts.outlierAlpha ?? 0.01;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(outlierAlpha) || outlierAlpha <= 0 || outlierAlpha >= 1) {
    return { error: "Outlier alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(groupA) || groupA.length < 2 || !Array.isArray(groupB) || groupB.length < 2) {
    return { error: "Each group must contain at least 2 multivariate samples." };
  }

  const p = groupA[0]?.length ?? 0;
  if (p < 2) {
    return { error: "Hotelling's T² requires at least 2 numeric features." };
  }

  const validateGroup = (g: number[][], label: string): string | null => {
    for (let i = 0; i < g.length; i++) {
      if (!Array.isArray(g[i]) || g[i]!.length !== p) {
        return `Group ${label} row ${i + 1} has ${g[i]?.length ?? 0} features (expected ${p}).`;
      }
      for (let j = 0; j < p; j++) {
        if (!Number.isFinite(g[i]![j])) {
          return `Group ${label} row ${i + 1}, feature ${j + 1} is not finite.`;
        }
      }
    }
    return null;
  };
  const errA = validateGroup(groupA, "A");
  if (errA) return { error: errA };
  const errB = validateGroup(groupB, "B");
  if (errB) return { error: errB };

  const nA = groupA.length;
  const nB = groupB.length;
  const df1 = p;
  const df2 = nA + nB - p - 1;
  if (df2 < 1) {
    return { error: `Need nA + nB - p - 1 >= 1 residual df (got ${df2}).` };
  }

  const meanA = colMeans(groupA, p);
  const meanB = colMeans(groupB, p);
  const diff = meanA.map((v, j) => v - meanB[j]!);

  // Pooled covariance matrix S_p
  const pooledDf = nA + nB - 2;
  const sp: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  for (const row of groupA) {
    for (let i = 0; i < p; i++) {
      const di = row[i]! - meanA[i]!;
      for (let j = i; j < p; j++) {
        sp[i]![j] = sp[i]![j]! + di * (row[j]! - meanA[j]!);
      }
    }
  }
  for (const row of groupB) {
    for (let i = 0; i < p; i++) {
      const di = row[i]! - meanB[i]!;
      for (let j = i; j < p; j++) {
        sp[i]![j] = sp[i]![j]! + di * (row[j]! - meanB[j]!);
      }
    }
  }
  for (let i = 0; i < p; i++) {
    for (let j = i; j < p; j++) {
      const v = sp[i]![j]! / pooledDf;
      sp[i]![j] = v;
      sp[j]![i] = v;
    }
  }

  const spInv = invertMatrix(sp);
  if (!spInv) {
    return { error: "Pooled covariance matrix is singular or collinear; cannot invert." };
  }

  const mahalanobisD2 = quadForm(diff, spInv);
  const mahalanobisD = Math.sqrt(mahalanobisD2);
  const tSquared = ((nA * nB) / (nA + nB)) * mahalanobisD2;
  const f = (df2 / (pooledDf * p)) * tSquared;
  const pValue = Number.isFinite(f) ? Math.max(0, Math.min(1, 1 - centralFCdf(f, df1, df2))) : 0;
  const significant = pValue < alpha;

  // Fisher LDA weights w = S_p^-1 d, unit-normalized
  const rawW = new Array<number>(p).fill(0);
  let wNormSq = 0;
  for (let i = 0; i < p; i++) {
    let s = 0;
    for (let j = 0; j < p; j++) s += spInv[i]![j]! * diff[j]!;
    rawW[i] = s;
    wNormSq += s * s;
  }
  const wNorm = Math.sqrt(wNormSq);
  const ldaWeights = rawW.map((w) => (wNorm > 0 ? w / wNorm : 0));

  const featureNames =
    opts.featureNames && opts.featureNames.length === p
      ? opts.featureNames
      : Array.from({ length: p }, (_, j) => `F${j + 1}`);

  const features: HotellingFeatureRow[] = featureNames.map((feature, j) => {
    const pooledSd = Math.sqrt(Math.max(0, sp[j]![j]!));
    const cohensD = pooledSd > 0 ? diff[j]! / pooledSd : 0;
    return {
      feature,
      meanA: meanA[j]!,
      meanB: meanB[j]!,
      diff: diff[j]!,
      pooledSd,
      cohensD,
      ldaWeight: ldaWeights[j]!,
      ldaWeightRaw: rawW[j]!,
    };
  });

  // Per-sample Mahalanobis D² from own-group centroid using pooled S_p^-1.
  // S_p is estimated (pooled df ν) and the centroid is the sample's own, so
  // a χ²_p reference is anti-conservative; use the Hotelling F calibration
  // F = ((ν−p+1)/(νp))·(n_g/(n_g−1))·D² ~ F(p, ν−p+1), and Bonferroni-flag
  // across all screened samples.
  const samples: MahalanobisSampleRow[] = [];
  let outlierCount = 0;
  const totalSamples = nA + nB;
  const pushSamples = (g: number[][], mean: number[], label: "A" | "B") => {
    const ng = g.length;
    for (let i = 0; i < g.length; i++) {
      const centered = g[i]!.map((v, j) => v - mean[j]!);
      // Leave-one-out pooled covariance + LOO centroid: an extreme
      // sample otherwise inflates S_p and masks itself.
      const looScale = ng / (ng - 1);
      const spLoo = sp.map((row, r) =>
        row.map((v, c) => (pooledDf * v - looScale * centered[r]! * centered[c]!) / (pooledDf - 1)),
      );
      const spLooInv = pooledDf > 1 ? invertMatrix(spLoo) : null;
      const looCentered = centered.map((v) => v * looScale);
      const d2 = spLooInv ? quadForm(looCentered, spLooInv) : quadForm(centered, spInv);
      const dfF2 = pooledDf - p;
      const fStat = dfF2 > 0 ? ((dfF2 / ((pooledDf - 1) * p)) * d2 * (ng - 1)) / ng : 0;
      const pOutlier =
        dfF2 > 0 ? Math.max(0, Math.min(1, 1 - centralFCdf(fStat, p, dfF2))) : 1;
      const isOutlier = pOutlier < outlierAlpha / totalSamples;
      if (isOutlier) outlierCount++;
      samples.push({ group: label, index: i + 1, d2, pOutlier, isOutlier });
    }
  };
  pushSamples(groupA, meanA, "A");
  pushSamples(groupB, meanB, "B");

  const table: TableData = {
    columns: [
      "Feature",
      "Mean A",
      "Mean B",
      "Diff (A-B)",
      "Pooled SD",
      "Cohen's d",
      "LDA Weight (unit-normalized)",
    ],
    rows: features.map((ft) => [
      ft.feature,
      ft.meanA.toFixed(3),
      ft.meanB.toFixed(3),
      ft.diff.toFixed(3),
      ft.pooledSd.toFixed(3),
      ft.cohensD.toFixed(3),
      ft.ldaWeight.toFixed(3),
    ]),
  };

  return {
    nA,
    nB,
    pFeatures: p,
    alpha,
    outlierAlpha,
    mahalanobisD2,
    mahalanobisD,
    tSquared,
    f,
    df1,
    df2,
    pValue,
    significant,
    features,
    samples,
    outlierCount,
    table,
  };
}
