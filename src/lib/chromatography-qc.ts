// Chromatography & HPLC/FPLC System Suitability (USP <621> / Ph. Eur.) (Roadmap D4-20).
import type { TableData } from "../store/types";

export interface ChromatographyPeakInput {
  tR: number;
  t0?: number;
  widthMethod: "half-height" | "tangent";
  width: number;
  frontWidth05?: number;
  tailWidth05?: number;
  columnLengthMm?: number;
}

export interface ChromatographyPeakResult {
  capacityFactor: number | null;
  theoreticalPlates: number;
  platesPerMeter: number | null;
  hetpUm: number | null;
  uspTailingFactor: number | null;
  tailingGrade: string | null;
  table: TableData;
}

export function computeChromatographyPeak(
  input: ChromatographyPeakInput,
): ChromatographyPeakResult | { error: string } {
  const t0 = input.t0 ?? 0;
  if (input.widthMethod !== "half-height" && input.widthMethod !== "tangent") {
    return { error: `Unknown width method "${String(input.widthMethod)}"; use "half-height" or "tangent".` };
  }
  if (!Number.isFinite(input.tR) || input.tR <= 0) {
    return { error: "Retention time (tR) must be positive." };
  }
  if (!Number.isFinite(t0) || t0 < 0 || input.tR <= t0) {
    return { error: "Void time (t0) must be >= 0 and strictly less than tR." };
  }
  if (!Number.isFinite(input.width) || input.width <= 0) {
    return { error: "Peak width must be positive." };
  }
  if (input.columnLengthMm !== undefined && (!Number.isFinite(input.columnLengthMm) || input.columnLengthMm <= 0)) {
    return { error: "Column length must be positive." };
  }

  if ((input.frontWidth05 === undefined) !== (input.tailWidth05 === undefined)) {
    return { error: "Provide both 5%-height front and tail widths, or neither." };
  }
  const hasTailing = input.frontWidth05 !== undefined && input.tailWidth05 !== undefined;
  if (hasTailing) {
    if (
      !Number.isFinite(input.frontWidth05!) ||
      input.frontWidth05! <= 0 ||
      !Number.isFinite(input.tailWidth05!) ||
      input.tailWidth05! <= 0
    ) {
      return { error: "5%-height front and tail widths must both be positive." };
    }
  }

  const capacityFactor = t0 > 0 ? (input.tR - t0) / t0 : null;
  const coeff = input.widthMethod === "half-height" ? 5.54 : 16;
  const theoreticalPlates = coeff * Math.pow(input.tR / input.width, 2);
  const platesPerMeter = input.columnLengthMm ? theoreticalPlates / (input.columnLengthMm / 1000) : null;
  const hetpUm = input.columnLengthMm ? (input.columnLengthMm * 1000) / theoreticalPlates : null;

  let uspTailingFactor: number | null = null;
  let tailingGrade: string | null = null;
  if (hasTailing) {
    uspTailingFactor = (input.frontWidth05! + input.tailWidth05!) / (2 * input.frontWidth05!);
    if (uspTailingFactor < 0.8) {
      tailingGrade = "Fronting (T < 0.8)";
    } else if (uspTailingFactor <= 1.5) {
      tailingGrade = "T in 0.8–1.5 (descriptive band)";
    } else if (uspTailingFactor <= 2.0) {
      tailingGrade = "T in 1.5–2.0 (descriptive band)";
    } else {
      tailingGrade = "Tailing (T > 2.0)";
    }
  }

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Retention Time (tR)", input.tR.toFixed(2), "min"],
      ["Capacity Factor (k')", capacityFactor !== null ? capacityFactor.toFixed(2) : "—", "—"],
      ["Theoretical Plates (N)", Math.round(theoreticalPlates).toString(), "plates"],
      ["Plates / meter", platesPerMeter !== null ? Math.round(platesPerMeter).toString() : "—", "N/m"],
      ["HETP", hetpUm !== null ? hetpUm.toFixed(2) : "—", "µm"],
      ["USP Tailing Factor (T)", uspTailingFactor !== null ? uspTailingFactor.toFixed(2) : "—", tailingGrade ?? "—"],
    ],
  };

  return {
    capacityFactor,
    theoreticalPlates,
    platesPerMeter,
    hetpUm,
    uspTailingFactor,
    tailingGrade,
    table,
  };
}

export interface PeakResolutionInput {
  t0?: number;
  tR1: number;
  w50_1: number;
  tR2: number;
  w50_2: number;
}

export interface PeakResolutionResult {
  resolution: number;
  selectivity: number | null;
  grade: string;
  table: TableData;
}

export function computePeakResolution(input: PeakResolutionInput): PeakResolutionResult | { error: string } {
  const t0 = input.t0 ?? 0;
  if (!Number.isFinite(t0) || t0 < 0) return { error: "Void time (t0) cannot be negative." };
  if (!Number.isFinite(input.tR1) || !Number.isFinite(input.tR2)) {
    return { error: "Retention times must be finite." };
  }
  if (input.tR1 <= t0) return { error: "tR1 must be strictly greater than t0." };
  if (input.tR2 <= input.tR1) return { error: "tR2 must be strictly greater than tR1." };
  if (!Number.isFinite(input.w50_1) || input.w50_1 <= 0 || !Number.isFinite(input.w50_2) || input.w50_2 <= 0) {
    return { error: "Half-height peak widths must be positive." };
  }

  const resolution = (1.18 * (input.tR2 - input.tR1)) / (input.w50_1 + input.w50_2);
  // α needs a measured void time; without t0, tR2/tR1 is not selectivity (C11).
  const selectivity = t0 > 0 ? (input.tR2 - t0) / (input.tR1 - t0) : null;
  const grade = resolution >= 1.5 ? "Baseline resolved (Rs ≥ 1.5)" : "Incomplete separation (Rs < 1.5)";

  const table: TableData = {
    columns: ["Metric", "Value", "Units"],
    rows: [
      ["Peak 1 (tR1)", input.tR1.toFixed(2), "min"],
      ["Peak 2 (tR2)", input.tR2.toFixed(2), "min"],
      ["USP Resolution (Rs)", resolution.toFixed(2), grade],
      ["Selectivity (α)", selectivity !== null ? selectivity.toFixed(3) : "— (needs t0)", "—"],
    ],
  };

  return { resolution, selectivity, grade, table };
}

export interface InjectionRsdInput {
  values: number[];
  maxRsdPct?: number;
}

export interface InjectionRsdResult {
  n: number;
  mean: number;
  sd: number;
  rsdPct: number;
  min: number;
  max: number;
  maxRsdPct: number;
  pass: boolean;
  table: TableData;
}

export function computeInjectionRsd(input: InjectionRsdInput): InjectionRsdResult | { error: string } {
  const maxRsdPct = input.maxRsdPct ?? 2.0;
  if (!Number.isFinite(maxRsdPct) || maxRsdPct <= 0) {
    return { error: "Max %RSD limit must be positive." };
  }
  if (!Array.isArray(input.values) || input.values.length < 3) {
    return { error: "Provide at least 3 replicate injections for %RSD." };
  }
  for (let i = 0; i < input.values.length; i++) {
    if (!Number.isFinite(input.values[i]) || input.values[i]! <= 0) {
      return { error: `Injection ${i + 1} must be a positive finite number.` };
    }
  }

  const n = input.values.length;
  const mean = input.values.reduce((a, b) => a + b, 0) / n;
  let sse = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of input.values) {
    const d = v - mean;
    sse += d * d;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const sd = Math.sqrt(sse / (n - 1));
  const rsdPct = (sd / mean) * 100;
  const pass = rsdPct <= maxRsdPct;

  const table: TableData = {
    columns: ["Metric", "Value", "Status"],
    rows: [
      ["Replicates (n)", String(n), "—"],
      ["Mean", mean.toFixed(2), "—"],
      ["SD", sd.toFixed(3), "—"],
      ["%RSD", `${rsdPct.toFixed(2)}%`, pass ? "PASS" : "FAIL"],
      ["Acceptance Limit", `≤ ${maxRsdPct.toFixed(2)}%`, pass ? "PASS" : "FAIL"],
    ],
  };

  return { n, mean, sd, rsdPct, min, max, maxRsdPct, pass, table };
}
