// Clark & Evans (1954) Spatial Nearest-Neighbor Dispersion Index (R) + Donnelly (1978) Edge Correction (Roadmap S2-518).
// Reference: Clark & Evans (1954), Ecology 35(4):445-453; Donnelly (1978), Sim Stud Archaeology.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export interface ClarkEvansInput {
  meanObservedDist: number;
  pointCount: number;
  studyArea: number;
  perimeter: number;
}

export interface ClarkEvansResult {
  density: number | null;
  expectedCsrDist: number;
  clarkEvansR: number;
  standardError: number;
  zScore: number;
  twoSidedP: number;
  edgeCorrected: boolean;
  pattern: string;
  tableData: TableData;
}

export type ClarkEvansOutput =
  | ({ ok: true } & ClarkEvansResult)
  | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const res = poly * Math.exp(-z * z);
  return x >= 0 ? res : 2 - res;
}

export function computeClarkEvans(input: ClarkEvansInput): ClarkEvansOutput {
  const { meanObservedDist, pointCount, studyArea, perimeter } = input;
  // Sweep210: meanObservedDist = 0 is a real observation (all points
  // coincident, R = 0); pointCount 2-3 still defines the CSR expectation
  // and SE, so allow n >= 2.
  if (!Number.isFinite(meanObservedDist) || meanObservedDist < 0 || meanObservedDist > 1000000000) {
    return { ok: false, error: "meanObservedDist must be finite, >= 0, and <= 1000000000." };
  }
  if (!Number.isFinite(pointCount) || !Number.isInteger(pointCount) || pointCount < 2 || pointCount > 1000000) {
    return { ok: false, error: "pointCount must be an integer 2-1000000." };
  }
  if (!Number.isFinite(studyArea) || studyArea <= 0) {
    return { ok: false, error: "studyArea must be finite and > 0." };
  }
  if (!Number.isFinite(perimeter) || perimeter < 0) {
    return { ok: false, error: "perimeter must be finite and >= 0 (0 = classical uncorrected)." };
  }

  // Density can overflow (n=4, A=1e-320) while R/z/p stay finite; null it.
  const densityRaw = pointCount / studyArea;
  const density = Number.isFinite(densityRaw) ? densityRaw : null;
  const sqrtAreaOverN = Math.sqrt(studyArea) / Math.sqrt(pointCount);
  const edgeCorrected = perimeter > 0;

  let expectedCsrDist: number;
  let standardError: number;
  if (edgeCorrected) {
    // Donnelly (1978) finite-window edge correction
    expectedCsrDist = 0.5 * sqrtAreaOverN + (0.0514 + 0.0412 / Math.sqrt(pointCount)) * (perimeter / pointCount);
    const variance = (0.070 * studyArea) / (pointCount * pointCount) + (0.037 * perimeter * Math.sqrt(studyArea)) / Math.pow(pointCount, 2.5);
    standardError = Math.sqrt(variance);
  } else {
    expectedCsrDist = 0.5 * sqrtAreaOverN;
    // Exact Clark & Evans constant: sqrt((4 - pi) / (4 * pi)) = 0.26136...
    const ceConst = Math.sqrt((4 - Math.PI) / (4 * Math.PI));
    standardError = (ceConst * Math.sqrt(studyArea)) / pointCount;
  }

  const clarkEvansR = meanObservedDist / expectedCsrDist;
  const zScore = (meanObservedDist - expectedCsrDist) / standardError;
  const twoSidedP = Math.max(0, Math.min(1, erfcApprox(Math.abs(zScore) / Math.SQRT2)));

  const pattern = twoSidedP < 0.05
    ? clarkEvansR < 1
      ? "Significantly clustered / aggregated (R < 1, p < 0.05)"
      : "Significantly dispersed / regular (R > 1, p < 0.05)"
    : "Consistent with Complete Spatial Randomness (CSR, p >= 0.05)";

  return finiteOk({
    ok: true,
    density,
    expectedCsrDist,
    clarkEvansR,
    standardError,
    zScore,
    twoSidedP,
    edgeCorrected,
    pattern,
    tableData: {
      columns: ["Clark-Evans Spatial NN Metric", "Value", "Notes"],
      rows: [
        ["Clark-Evans index (R = r_O / r_E)", clarkEvansR.toFixed(6), pattern],
        ["Observed / Expected NN dist", `${meanObservedDist.toPrecision(5)} / ${expectedCsrDist.toPrecision(5)}`, edgeCorrected ? "Donnelly (1978) edge-corrected" : "Classical Clark & Evans (1954)"],
        ["Point density (n / A)", density === null ? "undefined (overflow)" : density.toPrecision(5), `n = ${String(pointCount)}, A = ${studyArea.toPrecision(5)}`],
        ["z-score / two-sided p-value", `${zScore.toFixed(4)} / ${twoSidedP < 1e-4 ? twoSidedP.toExponential(3) : twoSidedP.toFixed(6)}`, `SE = ${standardError.toPrecision(5)}`],
      ],
    },
  });
}
