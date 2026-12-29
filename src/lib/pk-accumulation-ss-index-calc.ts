// PK steady-state accumulation index, peak-trough fluctuation and
// washout half-lives to threshold (Roadmap D4-151).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface AccumulationResult {
  accumulationIndex: number;
  fractionRemainingAtTau: number;
  hoursTo90PctSs: number;
  tableData: TableData;
}

export function computePkAccumulationIndex(input: { halfLifeH: number; tauH: number }): Result<AccumulationResult> {
  const { halfLifeH, tauH } = input ?? ({} as never);
  if ([halfLifeH, tauH].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Half-life and dosing interval must be positive." };
  }
  const k = Math.LN2 / halfLifeH;
  const fractionRemainingAtTau = Math.exp(-k * tauH);
  const accumulationIndex = 1 / (1 - fractionRemainingAtTau);
  const hoursTo90PctSs = Math.log(10) / k;
  const tableData: TableData = {
    columns: ["PK accumulation", "Value"],
    rows: [
      ["Accumulation index R_ss", accumulationIndex.toFixed(3)],
      ["Fraction remaining at tau", fractionRemainingAtTau.toFixed(3)],
      ["Time to 90% of steady state", `${hoursTo90PctSs.toFixed(1)} h`],
    ],
  };
  if (![accumulationIndex, fractionRemainingAtTau, hoursTo90PctSs].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, accumulationIndex, fractionRemainingAtTau, hoursTo90PctSs, tableData };
}

export interface FluctuationResult {
  peakTroughRatio: number;
  fluctuationPct: number;
  swingPct: number;
  tableData: TableData;
}

export function computePkPeakTroughFluctuation(input: {
  cmaxSs: number;
  cminSs: number;
  cavgSs: number;
}): Result<FluctuationResult> {
  const { cmaxSs, cminSs, cavgSs } = input ?? ({} as never);
  if ([cmaxSs, cminSs, cavgSs].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Cmax,ss, Cmin,ss and Cavg,ss must be positive." };
  }
  if (cminSs > cmaxSs) return { ok: false, error: "Cmin,ss cannot exceed Cmax,ss." };
  if (cavgSs < cminSs || cavgSs > cmaxSs) return { ok: false, error: "Cavg,ss must lie between Cmin,ss and Cmax,ss." };
  const peakTroughRatio = cmaxSs / cminSs;
  const fluctuationPct = ((cmaxSs - cminSs) / cavgSs) * 100;
  const swingPct = ((cmaxSs - cminSs) / cminSs) * 100;
  const tableData: TableData = {
    columns: ["Peak-trough fluctuation", "Value"],
    rows: [
      ["Peak:trough ratio", peakTroughRatio.toFixed(2)],
      ["Fluctuation ((Cmax-Cmin)/Cavg)", `${fluctuationPct.toFixed(1)}%`],
      ["Swing ((Cmax-Cmin)/Cmin)", `${swingPct.toFixed(1)}%`],
    ],
  };
  if (![peakTroughRatio, fluctuationPct, swingPct].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, peakTroughRatio, fluctuationPct, swingPct, tableData };
}

export interface WashoutResult {
  halfLives: number;
  hours: number;
  days: number;
  tableData: TableData;
}

export function computePkWashoutThreshold(input: {
  startConc: number;
  thresholdConc: number;
  halfLifeH: number;
}): Result<WashoutResult> {
  const { startConc, thresholdConc, halfLifeH } = input ?? ({} as never);
  if ([startConc, thresholdConc, halfLifeH].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Start concentration, threshold and half-life must be positive." };
  }
  if (thresholdConc >= startConc) return { ok: false, error: "Threshold must be below the start concentration." };
  const halfLives = Math.log2(startConc / thresholdConc);
  const hours = halfLives * halfLifeH;
  const days = hours / 24;
  const tableData: TableData = {
    columns: ["PK washout", "Value"],
    rows: [
      ["Half-lives to threshold", halfLives.toFixed(2)],
      ["Washout time", `${hours.toFixed(1)} h (${days.toFixed(2)} d)`],
      ["Fraction remaining at threshold", `${((thresholdConc / startConc) * 100).toFixed(2)}%`],
    ],
  };
  if (![halfLives, hours, days].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, halfLives, hours, days, tableData };
}
