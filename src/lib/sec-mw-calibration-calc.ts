// Size-Exclusion Chromatography (SEC) MW Calibration, Resolution & Loading (Roadmap D4-76).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type SecStandard = {
  veMl: number;
  mwKda: number;
};

export function parseSecStandardsText(
  text: string,
): { ok: true; standards: SecStandard[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const standards: SecStandard[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t]/).map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: Ve(mL), MW(kDa).` };
    }
    // Header only when BOTH columns are labels (sweep 186: the
    // anisotropy/ISR fix from sweep 184 was not applied here, so a
    // corrupt first row "bad, 0.1" was silently dropped).
    if (
      i === 0 &&
      parts.every(
        (part) =>
          !/^-?\d/.test(part) && /[a-zA-Z]/.test(part) && !/^(nan|inf)/i.test(part),
      )
    ) {
      continue;
    }
    const veMl = parseStrictFinite(parts[0]);
    const mwKda = parseStrictFinite(parts[1]);
    if (veMl === null || mwKda === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (veMl <= 0 || mwKda <= 0) {
      return { ok: false, error: `Line ${i + 1} Ve and MW must be > 0.` };
    }
    standards.push({ veMl, mwKda });
  }
  if (standards.length < 3) {
    return { ok: false, error: "Enter at least 3 SEC molecular weight standards." };
  }
  return { ok: true, standards };
}

export type SecCalibrationResult =
  | {
      ok: true;
      intercept: number;
      slope: number;
      r2: number;
      unknownKav: number;
      predictedMwKda: number;
      oligomerRatio: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSecCalibration(input: {
  voidVolMl: number;
  totalVolMl: number;
  standards: SecStandard[];
  unknownVeMl: number;
  monomerMwKda?: number;
}): SecCalibrationResult {
  const { voidVolMl, totalVolMl, standards, unknownVeMl, monomerMwKda } = input;
  if (![voidVolMl, totalVolMl, unknownVeMl].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "V0, Vt, and unknown Ve must be finite and > 0." };
  }
  if (!(voidVolMl < totalVolMl)) {
    return { ok: false, error: "Void volume V0 must be strictly less than total volume Vt." };
  }
  if (!(unknownVeMl > voidVolMl && unknownVeMl < totalVolMl)) {
    return { ok: false, error: "Unknown Ve must lie strictly between V0 and Vt." };
  }
  if (!Array.isArray(standards) || standards.length < 3) {
    return { ok: false, error: "At least 3 MW standards are required." };
  }
  if (monomerMwKda !== undefined && (!Number.isFinite(monomerMwKda) || monomerMwKda <= 0)) {
    return { ok: false, error: "Monomer MW must be finite and > 0 kDa when provided." };
  }

  const span = totalVolMl - voidVolMl;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < standards.length; i++) {
    const s = standards[i];
    if (!Number.isFinite(s.veMl) || !Number.isFinite(s.mwKda) || s.mwKda <= 0) {
      return { ok: false, error: `Standard ${i + 1} must have finite Ve and MW > 0.` };
    }
    if (!(s.veMl > voidVolMl && s.veMl < totalVolMl)) {
      return { ok: false, error: `Standard ${i + 1} Ve (${s.veMl}) must lie strictly between V0 and Vt.` };
    }
    xs.push((s.veMl - voidVolMl) / span);
    ys.push(Math.log10(s.mwKda));
  }

  const xMean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const yMean = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - xMean;
    const dy = ys[i] - yMean;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (!(sxx > 1e-14)) {
    return { ok: false, error: "Standard elution volumes must be distinct." };
  }

  if (!(syy > 0)) {
    return { ok: false, error: "Standards must span more than one molecular weight." };
  }
  const slope = sxy / sxx;
  if (!(slope < 0)) {
    return { ok: false, error: "Calibration slope must be negative (larger MW elutes earlier); check Ve/MW columns are not swapped." };
  }
  const intercept = yMean - slope * xMean;
  const r2 = Math.min(1, (sxy * sxy) / (sxx * syy));
  const unknownKav = (unknownVeMl - voidVolMl) / span;
  const predictedMwKda = Math.pow(10, intercept + slope * unknownKav);
  const oligomerRatio = monomerMwKda ? predictedMwKda / monomerMwKda : null;
  if (!Number.isFinite(predictedMwKda) || (oligomerRatio !== null && !Number.isFinite(oligomerRatio))) {
    return { ok: false, error: "Predicted MW overflowed the finite range; check standard MW magnitudes." };
  }

  return {
    ok: true,
    intercept,
    slope,
    r2,
    unknownKav,
    predictedMwKda,
    oligomerRatio,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["Unknown Kav", unknownKav.toFixed(4), `Ve = ${unknownVeMl} mL`],
        ["Predicted MW", predictedMwKda.toPrecision(4), unknownKav < Math.min(...xs) || unknownKav > Math.max(...xs) ? "kDa (extrapolated beyond standards)" : "kDa"],
        ["Calibration R²", r2.toFixed(4), `log₁₀(MW) = ${intercept.toFixed(3)} ${slope >= 0 ? "+" : ""}${slope.toFixed(3)}·Kav`],
        ...(oligomerRatio !== null
          ? [["Oligomer Ratio", `${oligomerRatio.toFixed(2)}×`, `vs ${monomerMwKda} kDa monomer`]]
          : []),
      ],
    },
  };
}

export type SecResolutionResult =
  | {
      ok: true;
      resolution: number;
      selectivity: number;
      baselineSeparated: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSecResolution(input: {
  ve1Ml: number;
  w1Ml: number;
  ve2Ml: number;
  w2Ml: number;
  voidVolMl: number;
  totalVolMl: number;
}): SecResolutionResult {
  const { ve1Ml, w1Ml, ve2Ml, w2Ml, voidVolMl, totalVolMl } = input;
  if (![ve1Ml, w1Ml, ve2Ml, w2Ml, voidVolMl, totalVolMl].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All elution volumes, peak widths, V0, and Vt must be finite and > 0." };
  }
  if (!(voidVolMl < totalVolMl)) {
    return { ok: false, error: "V0 must be strictly less than Vt." };
  }
  if (!(ve1Ml > voidVolMl && ve2Ml > voidVolMl && ve1Ml < totalVolMl && ve2Ml < totalVolMl)) {
    return { ok: false, error: "Peak elution volumes Ve1 and Ve2 must lie strictly between V0 and Vt." };
  }
  const resolution = (2 * Math.abs(ve2Ml - ve1Ml)) / (w1Ml + w2Ml);
  const k1 = (ve1Ml - voidVolMl) / (totalVolMl - voidVolMl);
  const k2 = (ve2Ml - voidVolMl) / (totalVolMl - voidVolMl);
  const selectivity = Math.max(k1, k2) / Math.min(k1, k2);
  const baselineSeparated = resolution >= 1.5;

  return {
    ok: true,
    resolution,
    selectivity,
    baselineSeparated,
    tableData: {
      columns: ["Metric", "Value", "Verdict"],
      rows: [
        ["USP Resolution (Rs)", resolution.toFixed(3), baselineSeparated ? "Baseline (Rs ≥ 1.5)" : "Partial (< 1.5)"],
        ["Selectivity (α)", selectivity.toFixed(3), "Kav ratio"],
      ],
    },
  };
}

export type SecLoadingResult =
  | {
      ok: true;
      columnVolMl: number;
      analyticalLoadMl: number;
      desaltingLoadMl: number;
      linearVelocityCmH: number;
      runTimeMin: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSecLoading(input: {
  diameterMm: number;
  heightCm: number;
  flowRateMlMin: number;
}): SecLoadingResult {
  const { diameterMm, heightCm, flowRateMlMin } = input;
  if (![diameterMm, heightCm, flowRateMlMin].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Column diameter, bed height, and flow rate must be finite and > 0." };
  }
  const rCm = diameterMm / 20;
  const areaCm2 = Math.PI * rCm * rCm;
  const columnVolMl = areaCm2 * heightCm;
  const analyticalLoadMl = 0.02 * columnVolMl;
  const desaltingLoadMl = 0.05 * columnVolMl;
  const linearVelocityCmH = (flowRateMlMin * 60) / areaCm2;
  const runTimeMin = (1.5 * columnVolMl) / flowRateMlMin;

  return {
    ok: true,
    columnVolMl,
    analyticalLoadMl,
    desaltingLoadMl,
    linearVelocityCmH,
    runTimeMin,
    tableData: {
      columns: ["Parameter", "Value", "Units"],
      rows: [
        ["Column Volume (CV)", columnVolMl.toFixed(2), "mL"],
        ["Analytical Load (2% CV)", analyticalLoadMl.toFixed(2), "mL"],
        ["Desalting Load (5% CV)", desaltingLoadMl.toFixed(2), "mL"],
        ["Linear Velocity", linearVelocityCmH.toFixed(1), "cm/h"],
        ["1.5 CV Run Time", runTimeMin.toFixed(1), "min"],
      ],
    },
  };
}
