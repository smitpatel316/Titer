// Pure Analytical Calibration, ICH Q2(R1) LOD/LOQ & Weighted (1/x, 1/x²) Regression (Roadmap S2-31).
import { centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type CalibrationWeighting = "none" | "1/x" | "1/x2";

export interface CalibrationStandard {
  conc: number;
  response: number;
}

export interface CalibrationBackCalcRow {
  conc: number;
  response: number;
  weight: number;
  backCalcConc: number | null;
  percentRe: number | null;
  flag: "ok" | "out-of-spec" | "zero-nominal";
}

export interface CalibrationLodResult {
  n: number;
  weighting: CalibrationWeighting;
  slope: number;
  intercept: number;
  slopeSe: number;
  interceptSe: number;
  rSquared: number;
  syx: number;
  sigmaUsed: number;
  sigmaSource: "blank-sd" | "residual-syx";
  lod: number;
  loq: number;
  standards: CalibrationBackCalcRow[];
  unknownConc: number | null;
  unknownCiLow: number | null;
  unknownCiHigh: number | null;
  warnings: string[];
  table: TableData;
}

export function analyzeCalibrationCurve(
  standards: readonly CalibrationStandard[],
  opts?: {
    weighting?: CalibrationWeighting;
    blankSd?: number;
    unknownResponse?: number;
    alpha?: number;
  },
): CalibrationLodResult | { error: string } {
  const weighting = opts?.weighting ?? "none";
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (standards.length < 3) {
    return { error: "At least 3 calibration standards are required." };
  }
  if (standards.some((s) => !Number.isFinite(s.conc) || !Number.isFinite(s.response))) {
    return { error: "All concentrations and responses must be finite numbers." };
  }
  if (standards.some((s) => s.conc < 0)) {
    return { error: "Standard concentrations must be non-negative." };
  }
  if (opts?.unknownResponse !== undefined && !Number.isFinite(opts.unknownResponse)) {
    return { error: "Unknown response must be a finite number when provided." };
  }
  if (weighting !== "none" && standards.some((s) => s.conc <= 0)) {
    return { error: `Weighting "${weighting}" requires all standard concentrations to be strictly positive (> 0).` };
  }
  const distinctX = new Set(standards.map((s) => s.conc));
  if (distinctX.size < 2) {
    return { error: "At least 2 distinct standard concentrations are required." };
  }
  if (opts?.blankSd !== undefined && (!(opts.blankSd >= 0) || !Number.isFinite(opts.blankSd))) {
    return { error: "Blank SD must be a non-negative finite number." };
  }

  const rawWeights = standards.map((s) =>
    weighting === "1/x" ? 1 / s.conc : weighting === "1/x2" ? 1 / (s.conc * s.conc) : 1,
  );
  const rawSumW = rawWeights.reduce((a, b) => a + b, 0);
  // B2: normalize weights to mean 1 (w_i * n / sum w). Slope/intercept/SEs/R2
  // are weight-scale-invariant, but syx = sqrt(sum w r^2/df) is not: with raw
  // 1/x or 1/x^2 weights it carries concentration units, so LOD/LOQ depended
  // on the concentration unit. Normalized, syx is a weighted RMS residual in
  // response units and LOD/LOQ rescale exactly with the concentration unit.
  const weights = rawWeights.map((w) => (w * standards.length) / rawSumW);
  const sumW = weights.reduce((a, b) => a + b, 0);
  const xBar = standards.reduce((acc, s, i) => acc + weights[i]! * s.conc, 0) / sumW;
  const yBar = standards.reduce((acc, s, i) => acc + weights[i]! * s.response, 0) / sumW;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < standards.length; i++) {
    const w = weights[i]!;
    const dx = standards[i]!.conc - xBar;
    const dy = standards[i]!.response - yBar;
    sxx += w * dx * dx;
    syy += w * dy * dy;
    sxy += w * dx * dy;
  }
  if (![rawSumW, sumW, xBar, yBar, sxx, syy, sxy].every(Number.isFinite)) {
    return { error: "Calibration inputs are too large in magnitude; derived quantities overflowed." };
  }
  if (sxx <= 0) {
    return { error: "Weighted concentration variance is zero." };
  }

  const slope = sxy / sxx;
  if (!Number.isFinite(slope) || Math.abs(slope) < 1e-15) {
    return { error: "Fitted calibration slope is effectively zero; LOD/LOQ undefined." };
  }
  const intercept = yBar - slope * xBar;

  let ssRes = 0;
  for (let i = 0; i < standards.length; i++) {
    const r = standards[i]!.response - (intercept + slope * standards[i]!.conc);
    ssRes += weights[i]! * r * r;
  }
  const df = standards.length - 2;
  const mse = ssRes / df;
  const syx = Math.sqrt(mse);
  const rSquared = syy > 0 ? Math.max(0, 1 - ssRes / syy) : 1;
  const slopeSe = Math.sqrt(mse / sxx);
  const interceptSe = Math.sqrt(mse * (1 / sumW + (xBar * xBar) / sxx));

  const useBlank = opts?.blankSd !== undefined && opts.blankSd > 0;
  const sigmaUsed = useBlank ? opts!.blankSd! : syx;
  const sigmaSource = useBlank ? "blank-sd" : "residual-syx";
  const lod = (3.3 * sigmaUsed) / Math.abs(slope);
  const loq = (10 * sigmaUsed) / Math.abs(slope);
  if (
    ![intercept, syx, rSquared, slopeSe, interceptSe, sigmaUsed, lod, loq].every(
      Number.isFinite,
    )
  ) {
    return { error: "Calibration inputs are too large in magnitude; derived quantities overflowed." };
  }

  const positiveConcs = standards.filter((s) => s.conc > 0).map((s) => s.conc);
  const minPosConc = positiveConcs.length > 0 ? Math.min(...positiveConcs) : 0;
  const warnings: string[] = [];

  const backRows: CalibrationBackCalcRow[] = standards.map((s, i) => {
    const backCalcConc = (s.response - intercept) / slope;
    if (s.conc === 0) {
      return {
        conc: s.conc,
        response: s.response,
        weight: weights[i]!,
        backCalcConc,
        percentRe: null,
        flag: "zero-nominal",
      };
    }
    const percentRe = ((backCalcConc - s.conc) / s.conc) * 100;
    const limit = Math.abs(s.conc - minPosConc) < 1e-12 ? 20 : 15;
    const flag = Math.abs(percentRe) <= limit ? "ok" : "out-of-spec";
    if (flag === "out-of-spec") {
      warnings.push(
        `Standard ${s.conc} has %RE = ${percentRe.toFixed(1)}% (outside ±${limit}% acceptance limit).`,
      );
    }
    return {
      conc: s.conc,
      response: s.response,
      weight: weights[i]!,
      backCalcConc,
      percentRe,
      flag,
    };
  });

  if (
    backRows.some(
      (r) =>
        !Number.isFinite(r.weight) ||
        (r.backCalcConc !== null && !Number.isFinite(r.backCalcConc)) ||
        (r.percentRe !== null && !Number.isFinite(r.percentRe)),
    )
  ) {
    return { error: "Calibration inputs are too large in magnitude; derived quantities overflowed." };
  }

  if (rSquared < 0.99) {
    warnings.push(`Low weighted R² (${rSquared.toFixed(4)} < 0.99).`);
  }

  let unknownConc: number | null = null;
  let unknownCiLow: number | null = null;
  let unknownCiHigh: number | null = null;
  if (opts?.unknownResponse !== undefined) {
    const y0 = opts.unknownResponse;
    unknownConc = (y0 - intercept) / slope;
    if (!Number.isFinite(unknownConc)) {
      return { error: "Unknown concentration overflowed; check the unknown response magnitude." };
    }
    const minStdConc = Math.min(...standards.map((st) => st.conc));
    const maxStdConc = Math.max(...standards.map((st) => st.conc));
    if (unknownConc < minStdConc || unknownConc > maxStdConc) {
      warnings.push(
        `Unknown concentration ${unknownConc.toFixed(4)} is outside the standard range [${minStdConc}, ${maxStdConc}] (extrapolation).`,
      );
    }
    if (unknownConc < loq) {
      warnings.push(
        unknownConc < lod
          ? `Unknown concentration ${unknownConc.toFixed(4)} is below the LOD (${lod.toFixed(4)}).`
          : `Unknown concentration ${unknownConc.toFixed(4)} is below the LOQ (${loq.toFixed(4)}).`,
      );
    }
    if (weighting !== "none" && unknownConc <= 0) {
      warnings.push(
        "Weighted prediction interval is undefined for a non-positive unknown concentration; CI omitted.",
      );
    } else {
      // B3: new-observation variance is sigma^2 / w0 (w0 = normalized weight
      // at x0), not sigma^2. The leading 1 was only correct unweighted.
      const rawW0 =
        weighting === "1/x" ? 1 / unknownConc : weighting === "1/x2" ? 1 / (unknownConc * unknownConc) : 1;
      const w0 = (rawW0 * standards.length) / rawSumW;
      const tCrit = centralTQuantile(1 - alpha / 2, df);
      const sePred =
        (syx / Math.abs(slope)) *
        Math.sqrt(1 / w0 + 1 / sumW + ((unknownConc - xBar) ** 2) / sxx);
      unknownCiLow = unknownConc - tCrit * sePred;
      unknownCiHigh = unknownConc + tCrit * sePred;
      if (!Number.isFinite(sePred) || !Number.isFinite(unknownCiLow) || !Number.isFinite(unknownCiHigh)) {
        return { error: "Unknown prediction interval overflowed; check input magnitudes." };
      }
    }
  }

  const table: TableData = {
    columns: ["Nominal Conc", "Response", "Weight", "Back-Calc Conc", "%RE", "Flag"],
    rows: backRows.map((r) => [
      String(r.conc),
      r.response.toFixed(4),
      r.weight.toExponential(2),
      r.backCalcConc !== null ? r.backCalcConc.toFixed(3) : "",
      r.percentRe !== null ? r.percentRe.toFixed(1) : "",
      r.flag,
    ]),
  };

  return {
    n: standards.length,
    weighting,
    slope,
    intercept,
    slopeSe,
    interceptSe,
    rSquared,
    syx,
    sigmaUsed,
    sigmaSource,
    lod,
    loq,
    standards: backRows,
    unknownConc,
    unknownCiLow,
    unknownCiHigh,
    warnings,
    table,
  };
}
