// 3C-qPCR Chromatin Conformation Capture Digestion, BAC Standard & Crosslink Frequency QC (Roadmap D4-452).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface ThreeCDigestInput {
  ctCutSiteDigested: number;
  ctCutSiteUndigested: number;
  ctControlDigested: number;
  ctControlUndigested: number;
}
export interface ThreeCDigestResult {
  deltaCtCut: number;
  deltaCtControl: number;
  digestionEfficiencyPct: number;
  verdict: string;
  tableData: TableData;
}
export function computeThreeCDigestQc(input: ThreeCDigestInput): Result<ThreeCDigestResult> {
  const { ctCutSiteDigested, ctCutSiteUndigested, ctControlDigested, ctControlUndigested } = input;
  if (![ctCutSiteDigested, ctCutSiteUndigested, ctControlDigested, ctControlUndigested].every((v) => Number.isFinite(v) && v >= 5 && v <= 45)) {
    return { ok: false, error: "All Ct values must be finite and between 5 and 45." };
  }
  // Hagege et al. (2007) Nature Protocols: %R = 100 - 100 / 2^((Ct_R_D - Ct_C_D) - (Ct_R_U - Ct_C_U))
  const deltaCtCut = ctCutSiteDigested - ctCutSiteUndigested;
  const deltaCtControl = ctControlDigested - ctControlUndigested;
  const ddCt = deltaCtCut - deltaCtControl;
  const remainingFrac = Math.pow(2, -ddCt);
  // Sweep210: report the true (possibly negative) efficiency; clamping
  // -300% to 0.00% fabricated a plausible-looking result. The FAIL
  // verdict below is unchanged.
  const digestionEfficiencyPct = 100 * (1 - remainingFrac);
  const verdict = digestionEfficiencyPct >= 80
    ? "PASS (restriction digestion >= 80%; proceed to proximity ligation)"
    : digestionEfficiencyPct >= 60
      ? "BORDERLINE (60-80% digestion; interpret weak loops cautiously)"
      : "FAIL (< 60% digestion; repeat restriction digest before ligation)";
  return finiteOk({
    ok: true, deltaCtCut, deltaCtControl, digestionEfficiencyPct, verdict,
    tableData: {
      columns: ["3C-qPCR Digestion QC", "Value", "Notes"],
      rows: [
        ["Delta Ct (cut site D - U) / (control D - U)", `${deltaCtCut.toFixed(2)} / ${deltaCtControl.toFixed(2)}`, "Control primer spans uncut internal locus"],
        ["Restriction digestion efficiency (%)", digestionEfficiencyPct.toFixed(2), verdict],
      ],
    },
  });
}

export interface ThreeCBacNormInput {
  bacSlope: number;
  bacIntercept: number;
  sampleCt: number;
  controlSlope: number;
  controlIntercept: number;
  controlSampleCt: number;
}
export interface ThreeCBacNormResult {
  targetPcrEffPct: number;
  targetRelativeQty: number;
  controlRelativeQty: number;
  normalizedCrosslinkFreq: number;
  verdict: string;
  tableData: TableData;
}
export function computeThreeCBacNorm(input: ThreeCBacNormInput): Result<ThreeCBacNormResult> {
  const { bacSlope, bacIntercept, sampleCt, controlSlope, controlIntercept, controlSampleCt } = input;
  if (!Number.isFinite(bacSlope) || bacSlope >= -1 || bacSlope < -6) return { ok: false, error: "bacSlope must be between -6 and -1 (ideal ~ -3.32)." };
  if (!Number.isFinite(controlSlope) || controlSlope >= -1 || controlSlope < -6) return { ok: false, error: "controlSlope must be between -6 and -1." };
  if (![bacIntercept, sampleCt, controlIntercept, controlSampleCt].every((v) => Number.isFinite(v) && v >= 5 && v <= 50)) {
    return { ok: false, error: "Intercepts and sample Ct values must be 5-50." };
  }
  const targetPcrEffPct = (Math.pow(10, -1 / bacSlope) - 1) * 100;
  const logTarget = (sampleCt - bacIntercept) / bacSlope;
  const logCtrl = (controlSampleCt - controlIntercept) / controlSlope;
  if (Math.abs(logTarget) > 30 || Math.abs(logCtrl) > 30) {
    return { ok: false, error: "Ct is too far from the BAC standard curve intercept (extrapolation > 30 log10 units)." };
  }
  const targetRelativeQty = Math.pow(10, logTarget);
  const controlRelativeQty = Math.pow(10, logCtrl);
  const normalizedCrosslinkFreq = targetRelativeQty / controlRelativeQty;
  const verdict = targetPcrEffPct >= 90 && targetPcrEffPct <= 110
    ? "PASS (BAC primer efficiency 90-110%)"
    : "WARN (BAC standard-curve efficiency outside 90-110%)";
  return finiteOk({
    ok: true, targetPcrEffPct, targetRelativeQty, controlRelativeQty, normalizedCrosslinkFreq, verdict,
    tableData: {
      columns: ["3C-qPCR BAC Normalization", "Value", "Notes"],
      rows: [
        ["Target BAC PCR efficiency (%)", targetPcrEffPct.toFixed(1), verdict],
        ["Target / Control relative qty", `${targetRelativeQty.toExponential(3)} / ${controlRelativeQty.toExponential(3)}`, "10^((Ct - b) / slope)"],
        ["Normalized crosslinking frequency", normalizedCrosslinkFreq.toExponential(4), "Target_3C / Internal_Control_3C"],
      ],
    },
  });
}

export interface ThreeCLoopFoldInput {
  peakCrosslinkFreq: number;
  flankingBaselineFreq: number;
  unligatedControlFreq: number;
}
export interface ThreeCLoopFoldResult {
  foldOverFlank: number;
  signalToUnligatedRatio: number;
  verdict: string;
  tableData: TableData;
}
export function computeThreeCLoopFold(input: ThreeCLoopFoldInput): Result<ThreeCLoopFoldResult> {
  const { peakCrosslinkFreq, flankingBaselineFreq, unligatedControlFreq } = input;
  if (!Number.isFinite(peakCrosslinkFreq) || peakCrosslinkFreq < 0 || peakCrosslinkFreq > 1000000) {
    return { ok: false, error: "peakCrosslinkFreq must be in [0, 1000000]." };
  }
  if (![flankingBaselineFreq, unligatedControlFreq].every((v) => Number.isFinite(v) && v > 0 && v <= 1000000)) {
    return { ok: false, error: "flankingBaselineFreq and unligatedControlFreq must be in (0, 1000000]." };
  }
  const foldOverFlank = peakCrosslinkFreq / flankingBaselineFreq;
  const signalToUnligatedRatio = peakCrosslinkFreq / unligatedControlFreq;
  const verdict = foldOverFlank >= 2 && signalToUnligatedRatio >= 10
    ? "PASS (specific local chromatin loop peak above flanking polymer decay & unligated background)"
    : "WARN (weak loop enrichment over flanking fragments or elevated unligated background)";
  return finiteOk({
    ok: true, foldOverFlank, signalToUnligatedRatio, verdict,
    tableData: {
      columns: ["3C-qPCR Loop Specificity", "Value", "Notes"],
      rows: [
        ["Loop peak / flanking baseline", `${foldOverFlank.toFixed(2)}x`, "Target >= 2.0x local enrichment"],
        ["Signal / unligated (-T4 ligase) control", `${signalToUnligatedRatio.toFixed(1)}x`, verdict],
      ],
    },
  });
}
