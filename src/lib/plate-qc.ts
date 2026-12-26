// Pure HTS / ELISA Microplate QC Analyzer: Z'-factor, SSMD, S/B, S/N, %CV & edge drift (Roadmap D4-2c).
//
// Zero external dependencies. Implements Zhang et al. (1999) Z'-factor using
// sample SD (n - 1) and Zhang (2007) SSMD. Refuses invalid control arrays loudly.

export interface PlateQcInput {
  positiveControls: readonly number[];
  negativeControls: readonly number[];
  edgeValues?: readonly number[];
  interiorValues?: readonly number[];
}

export type PlateQcGrade = "excellent" | "marginal" | "unusable";

export interface PlateQcMetrics {
  nPos: number;
  nNeg: number;
  meanPos: number;
  sdPos: number;
  cvPosPct: number | null;
  meanNeg: number;
  sdNeg: number;
  cvNegPct: number | null;
  zPrime: number;
  ssmd: number;
  signalToBackground: number | null;
  signalToNoise: number | null;
  grade: PlateQcGrade;
  edgeDriftPct: number | null;
  warnings: string[];
}

function meanAndSampleSd(values: readonly number[]): { mean: number; sd: number } {
  const n = values.length;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / n;
  let ss = 0;
  for (const v of values) {
    const d = v - mean;
    ss += d * d;
  }
  return { mean, sd: Math.sqrt(ss / (n - 1)) };
}

function filterFinite(values: readonly number[]): number[] {
  return values.filter((v) => typeof v === "number" && Number.isFinite(v));
}

export function computePlateQc(input: PlateQcInput): PlateQcMetrics | { error: string } {
  const pos = filterFinite(input.positiveControls);
  const neg = filterFinite(input.negativeControls);
  const droppedWarnings: string[] = [];
  const noteDropped = (label: string, total: number, kept: number) => {
    const dropped = total - kept;
    if (dropped > 0) {
      droppedWarnings.push(
        `Dropped ${dropped} non-finite ${label} value(s) before computing plate QC; metrics use the remaining ${kept} value(s).`,
      );
    }
  };
  noteDropped("positive-control", input.positiveControls.length, pos.length);
  noteDropped("negative-control", input.negativeControls.length, neg.length);

  if (pos.length < 2) {
    return { error: "At least 2 finite positive control values are required." };
  }
  if (neg.length < 2) {
    return { error: "At least 2 finite negative control values are required." };
  }

  const p = meanAndSampleSd(pos);
  const n = meanAndSampleSd(neg);
  const separation = Math.abs(p.mean - n.mean);

  if (separation === 0) {
    return { error: "Positive and negative control means are identical; Z'-factor is undefined." };
  }

  const zPrime = 1 - (3 * (p.sd + n.sd)) / separation;
  const denomSsmd = Math.sqrt(p.sd * p.sd + n.sd * n.sd);
  const ssmd = denomSsmd > 0 ? (p.mean - n.mean) / denomSsmd : p.mean > n.mean ? Infinity : -Infinity;
  const signalToBackground = n.mean !== 0 ? p.mean / n.mean : null;
  const signalToNoise = n.sd > 0 ? separation / n.sd : null;
  const cvPosPct = p.mean !== 0 ? (p.sd / Math.abs(p.mean)) * 100 : null;
  const cvNegPct = n.mean !== 0 ? (n.sd / Math.abs(n.mean)) * 100 : null;

  const grade: PlateQcGrade =
    zPrime >= 0.5 ? "excellent" : zPrime >= 0 ? "marginal" : "unusable";

  const warnings: string[] = [...droppedWarnings];
  if (cvPosPct !== null && cvPosPct > 20) {
    warnings.push(`High positive-control variability (%CV = ${cvPosPct.toFixed(1)}%).`);
  }
  if (cvNegPct !== null && cvNegPct > 20) {
    warnings.push(`High negative-control variability (%CV = ${cvNegPct.toFixed(1)}%).`);
  }

  let edgeDriftPct: number | null = null;
  if (input.edgeValues && input.interiorValues) {
    const edge = filterFinite(input.edgeValues);
    const interior = filterFinite(input.interiorValues);
    const droppedEdge = input.edgeValues.length - edge.length;
    const droppedInterior = input.interiorValues.length - interior.length;
    if (droppedEdge > 0) {
      warnings.push(
        `Dropped ${droppedEdge} non-finite edge-well value(s) before computing edge drift.`,
      );
    }
    if (droppedInterior > 0) {
      warnings.push(
        `Dropped ${droppedInterior} non-finite interior-well value(s) before computing edge drift.`,
      );
    }
    if (edge.length >= 1 && interior.length >= 1) {
      const eMean = edge.reduce((a, b) => a + b, 0) / edge.length;
      const iMean = interior.reduce((a, b) => a + b, 0) / interior.length;
      if (iMean !== 0) {
        edgeDriftPct = (Math.abs(eMean - iMean) / Math.abs(iMean)) * 100;
        if (edgeDriftPct > 10) {
          warnings.push(
            `Edge-effect drift detected (${edgeDriftPct.toFixed(1)}% difference between edge and interior wells).`,
          );
        }
      }
    }
  }

  return {
    nPos: pos.length,
    nNeg: neg.length,
    meanPos: p.mean,
    sdPos: p.sd,
    cvPosPct,
    meanNeg: n.mean,
    sdNeg: n.sd,
    cvNegPct,
    zPrime,
    ssmd,
    signalToBackground,
    signalToNoise,
    grade,
    edgeDriftPct,
    warnings,
  };
}
