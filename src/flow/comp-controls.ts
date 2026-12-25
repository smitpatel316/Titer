// Single-stain compensation control spillover solver (Roadmap D4-1).
//
// Computes an N×N FCS/FlowJo row-vector spillover matrix S (S[i][j] = spill of
// fluorochrome i into detector j, diagonal = 1) from single-stain bead or cell
// controls + optional unstained baseline, then validates invertibility via
// `invertMatrix` from `./compensation`.
import { invertMatrix, type SpilloverMatrix } from "./compensation";

export interface CompControlTube {
  fluorochrome: string;
  channels: Record<string, readonly number[]>;
  positiveMask?: readonly boolean[];
  negativeMask?: readonly boolean[];
}

export interface CompControlOptions {
  fluorochromes: readonly string[];
  unstained?: Record<string, readonly number[]>;
  method?: "median" | "ols";
  topPositiveQuantile?: number;
  bottomNegativeQuantile?: number;
}

export interface CompChannelDiagnostic {
  fluorochrome: string;
  nPos: number;
  nNeg: number;
  posPrimaryMedian: number;
  negPrimaryMedian: number;
  conditionOk: boolean;
}

export interface CompControlResult {
  spillover: SpilloverMatrix;
  inverse: number[][];
  perChannelDiagnostics: CompChannelDiagnostic[];
  warnings: string[];
}

function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function quantileIndices(values: readonly number[], qLow: number, qHigh: number): {
  posIdx: number[];
  negIdx: number[];
} {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const n = order.length;
  const negCount = Math.max(1, Math.floor(n * qLow));
  const posCount = Math.max(1, Math.floor(n * (1 - qHigh)));
  const negIdx = order.slice(0, negCount).map((e) => e.i);
  const posIdx = order.slice(n - posCount).map((e) => e.i);
  return { posIdx, negIdx };
}

function olsSlope(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return NaN;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i]!;
    my += ys[i]!;
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i]! - my);
  }
  return sxx > 0 ? sxy / sxx : NaN;
}

/** Compute a validated FCS/FlowJo row-vector spillover matrix from single-stain controls. */
export function computeSpilloverFromControls(
  controls: readonly CompControlTube[],
  opts: CompControlOptions,
): CompControlResult | { error: string } {
  const fluorochromes = [...opts.fluorochromes];
  const n = fluorochromes.length;
  if (n < 2) return { error: "Compensation requires at least 2 fluorochromes." };

  const method = opts.method ?? "median";
  const qPos = opts.topPositiveQuantile ?? 0.15;
  const qNeg = opts.bottomNegativeQuantile ?? 0.25;
  const warnings: string[] = [];
  const diagnostics: CompChannelDiagnostic[] = [];
  const matrix: number[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));

  for (let i = 0; i < n; i++) {
    const fluor = fluorochromes[i]!;
    const tube = controls.find((t) => t.fluorochrome === fluor);
    if (!tube) {
      return { error: `Missing single-stain control tube for fluorochrome "${fluor}".` };
    }
    const primary = tube.channels[fluor];
    if (!primary || primary.length < 4) {
      return { error: `Control tube "${fluor}" has insufficient events in primary channel.` };
    }
    for (const det of fluorochromes) {
      const col = tube.channels[det];
      if (!col || col.length !== primary.length) {
        return { error: `Control tube "${fluor}" is missing matching detector channel "${det}".` };
      }
    }

    let posIdx: number[] = [];
    let negIdx: number[] = [];
    if (tube.positiveMask) {
      for (let k = 0; k < primary.length; k++) {
        if (tube.positiveMask[k]) posIdx.push(k);
      }
    }
    if (tube.negativeMask) {
      for (let k = 0; k < primary.length; k++) {
        if (tube.negativeMask[k]) negIdx.push(k);
      }
    }

    if (posIdx.length === 0 || (negIdx.length === 0 && !opts.unstained)) {
      const auto = quantileIndices(primary, qNeg, 1 - qPos);
      if (posIdx.length === 0) posIdx = auto.posIdx;
      if (negIdx.length === 0 && !opts.unstained) negIdx = auto.negIdx;
    }

    const posPrimaryMedian = median(posIdx.map((k) => primary[k]!));
    const negPrimaryVals =
      negIdx.length > 0
        ? negIdx.map((k) => primary[k]!)
        : opts.unstained?.[fluor] ?? [];
    const negPrimaryMedian = median(negPrimaryVals);
    const denom = posPrimaryMedian - negPrimaryMedian;

    if (!Number.isFinite(denom) || Math.abs(denom) <= 1e-9) {
      return { error: `Control tube "${fluor}" has zero primary signal separation (pos == neg).` };
    }

    diagnostics.push({
      fluorochrome: fluor,
      nPos: posIdx.length,
      nNeg: negPrimaryVals.length,
      posPrimaryMedian,
      negPrimaryMedian,
      conditionOk: denom > 0,
    });

    for (let j = 0; j < n; j++) {
      if (i === j) {
        matrix[i]![j] = 1;
        continue;
      }
      const det = fluorochromes[j]!;
      const detVals = tube.channels[det]!;
      let spill: number;
      if (method === "ols") {
        spill = olsSlope(primary, detVals);
      } else {
        const posDetMed = median(posIdx.map((k) => detVals[k]!));
        const negDetVals =
          negIdx.length > 0 ? negIdx.map((k) => detVals[k]!) : opts.unstained?.[det] ?? [];
        const negDetMed = median(negDetVals);
        spill = (posDetMed - negDetMed) / denom;
      }
      if (!Number.isFinite(spill)) {
        return { error: `Failed to compute spillover from "${fluor}" into "${det}".` };
      }
      if (spill > 1.0) {
        warnings.push(`High spillover (${(spill * 100).toFixed(1)}%) from ${fluor} into ${det}.`);
      } else if (spill < -0.05) {
        warnings.push(`Negative spillover (${(spill * 100).toFixed(1)}%) from ${fluor} into ${det}.`);
      }
      matrix[i]![j] = spill;
    }
  }

  let inverse: number[][];
  try {
    inverse = invertMatrix(matrix);
  } catch (err) {
    return { error: `Computed spillover matrix is singular: ${String(err)}` };
  }

  return {
    spillover: { fluorochromes, matrix },
    inverse,
    perChannelDiagnostics: diagnostics,
    warnings,
  };
}
