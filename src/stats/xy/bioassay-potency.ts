// USP <1034> Parallel-Line Bioassay Relative Potency & Fieller 95% CI (Roadmap S2-73).
import { centralFCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface BioassayPoint {
  dose: number;
  response: number;
}

export interface BioassayInput {
  standard: BioassayPoint[];
  test: BioassayPoint[];
  alpha?: number;
}

export interface BioassaySuccess {
  ok: true;
  nStandard: number;
  nTest: number;
  alpha: number;
  slopeStandard: number;
  slopeTest: number;
  commonSlope: number;
  fRegression: number;
  pRegression: number;
  fParallelism: number;
  pParallelism: number;
  log10Potency: number;
  relativePotency: number;
  relativePotencyPct: number;
  fiellerG: number;
  potencyCi: [number, number] | null;
  potencyPctCi: [number, number] | null;
  regressionValid: boolean;
  parallelismValid: boolean;
  fiellerValid: boolean;
  overallValid: boolean;
  tableData: TableData;
}

export interface BioassayError {
  ok: false;
  error: string;
}

export type BioassayResult = BioassaySuccess | BioassayError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseBioassayArm(
  text: string,
): { ok: true; points: BioassayPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 3) {
    return { ok: false, error: "Each arm requires at least 3 (dose, response) points." };
  }
  const points: BioassayPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must have 2 values: dose, response.` };
    }
    const dose = parseStrictFinite(tokens[0]);
    const response = parseStrictFinite(tokens[1]);
    if (dose === null || dose <= 0) {
      return { ok: false, error: `Row ${i + 1} dose must be a finite number > 0.` };
    }
    if (response === null) {
      return { ok: false, error: `Row ${i + 1} response must be a valid finite number.` };
    }
    points.push({ dose, response });
  }
  return { ok: true, points };
}

function armSums(points: BioassayPoint[]) {
  const n = points.length;
  const xs = points.map((p) => Math.log10(p.dose));
  const ys = points.map((p) => p.response);
  const xBar = xs.reduce((a, b) => a + b, 0) / n;
  const yBar = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - xBar;
    const dy = ys[i] - yBar;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  const sse = Math.max(0, syy - (sxx > 0 ? (sxy * sxy) / sxx : 0));
  return { n, xBar, yBar, sxx, syy, sxy, slope, sse };
}

function fmtP(p: number): string {
  if (p < 1e-4 && p > 0) return p.toExponential(2);
  return p.toFixed(4);
}

export function computeParallelLinePotency(input: BioassayInput): BioassayResult {
  const { standard, test, alpha = 0.05 } = input;
  if (!Array.isArray(standard) || standard.length < 3 || !Array.isArray(test) || test.length < 3) {
    return { ok: false, error: "Both standard and test arms require at least 3 points." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (const [label, arm] of [["Standard", standard], ["Test", test]] as const) {
    for (let i = 0; i < arm.length; i++) {
      if (!Number.isFinite(arm[i].dose) || arm[i].dose <= 0) {
        return { ok: false, error: `${label} row ${i + 1} dose must be > 0.` };
      }
      if (!Number.isFinite(arm[i].response)) {
        return { ok: false, error: `${label} row ${i + 1} response must be finite.` };
      }
    }
  }

  const s = armSums(standard);
  const t = armSums(test);
  if (s.sxx <= 1e-12 || t.sxx <= 1e-12) {
    return { ok: false, error: "Each arm must contain at least 2 distinct dose levels." };
  }

  const totalN = s.n + t.n;
  const pooledSxx = s.sxx + t.sxx;
  const pooledSxy = s.sxy + t.sxy;
  const commonSlope = pooledSxy / pooledSxx;
  if (Math.abs(commonSlope) <= 1e-12) {
    return { ok: false, error: "Common dose-response slope is zero; relative potency is undefined." };
  }

  // Parallelism ANOVA F-test
  const ssRegSep = (s.sxy * s.sxy) / s.sxx + (t.sxy * t.sxy) / t.sxx;
  const ssRegCom = (pooledSxy * pooledSxy) / pooledSxx;
  const ssPar = Math.max(0, ssRegSep - ssRegCom);
  const sseSep = s.sse + t.sse;
  const dfSep = totalN - 4;
  const msSep = dfSep > 0 ? sseSep / dfSep : 0;

  let fParallelism = 0;
  let pParallelism = 1;
  if (msSep > 1e-30) {
    fParallelism = ssPar / msSep;
    pParallelism = Math.min(1, Math.max(0, 1 - centralFCdf(fParallelism, 1, dfSep)));
  } else if (ssPar > 1e-12) {
    fParallelism = 1e12;
    pParallelism = 0;
  }

  // Common-slope model variance for regression & Fieller CI
  const sseCom = sseSep + ssPar;
  const dfCom = totalN - 3;
  const s2 = dfCom > 0 ? sseCom / dfCom : 0;
  const fRegression = s2 > 1e-30 ? ssRegCom / s2 : ssRegCom > 0 ? 1e12 : 0;
  const pRegression =
    s2 > 1e-30
      ? Math.min(1, Math.max(0, 1 - centralFCdf(fRegression, 1, dfCom)))
      : 0;

  // Log10 relative potency (sign-invariant for positive & negative slopes)
  const ratio = (t.yBar - s.yBar) / commonSlope;
  const log10Potency = s.xBar - t.xBar + ratio;
  const relativePotency = Math.pow(10, log10Potency);
  const relativePotencyPct = relativePotency * 100;

  // Fieller's theorem 95% CI
  const tCrit = centralTQuantile(1 - alpha / 2, dfCom);
  const v11 = s2 * (1 / s.n + 1 / t.n);
  const v22 = s2 / pooledSxx;
  const fiellerG = (tCrit * tCrit * v22) / (commonSlope * commonSlope);

  let potencyCi: [number, number] | null = null;
  let potencyPctCi: [number, number] | null = null;
  if (fiellerG < 1) {
    const center = s.xBar - t.xBar + ratio / (1 - fiellerG);
    const disc = (1 - fiellerG) * v11 + ratio * ratio * v22;
    const half = (tCrit / (Math.abs(commonSlope) * (1 - fiellerG))) * Math.sqrt(Math.max(0, disc));
    potencyCi = [Math.pow(10, center - half), Math.pow(10, center + half)];
    potencyPctCi = [potencyCi[0] * 100, potencyCi[1] * 100];
  }

  const regressionValid = pRegression < alpha;
  const parallelismValid = pParallelism >= alpha;
  const fiellerValid = fiellerG < 1;
  const overallValid = regressionValid && parallelismValid && fiellerValid;

  const tableData: TableData = {
    columns: ["Metric", "Value", "CI / df", "Notes"],
    rows: [
      [
        "Relative Potency",
        `${relativePotencyPct.toFixed(1)}%`,
        potencyPctCi ? `[${potencyPctCi[0].toFixed(1)}%, ${potencyPctCi[1].toFixed(1)}%]` : "Unbounded (g≥1)",
        `${relativePotency.toFixed(4)}× reference`,
      ],
      [
        "Common Slope (log10)",
        commonSlope.toFixed(3),
        `F = ${fRegression.toFixed(2)} (1, ${dfCom})`,
        `p = ${fmtP(pRegression)} (${regressionValid ? "Pass" : "Fail"})`,
      ],
      [
        "Parallelism Test",
        `F = ${fParallelism.toFixed(3)}`,
        `df = 1, ${dfSep}`,
        `p = ${fmtP(pParallelism)} (${parallelismValid ? "Parallel" : "Non-parallel"})`,
      ],
      ["Slopes (Std / Test)", `${s.slope.toFixed(2)} / ${t.slope.toFixed(2)}`, `g = ${fiellerG.toFixed(4)}`, overallValid ? "Assay Valid" : "Assay Invalid"],
    ],
  };

  return {
    ok: true,
    nStandard: s.n,
    nTest: t.n,
    alpha,
    slopeStandard: s.slope,
    slopeTest: t.slope,
    commonSlope,
    fRegression,
    pRegression,
    fParallelism,
    pParallelism,
    log10Potency,
    relativePotency,
    relativePotencyPct,
    fiellerG,
    potencyCi,
    potencyPctCi,
    regressionValid,
    parallelismValid,
    fiellerValid,
    overallValid,
    tableData,
  };
}
