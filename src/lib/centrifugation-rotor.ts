// Centrifugation (RCF/RPM), Ultracentrifuge k-Factor & Sucrose Gradient (Roadmap D4-26).
import type { TableData } from "../store/types";

export const RCF_CONST = 1.118e-5;
export const K_FACTOR_CONST = 1e13 / (4 * Math.PI * Math.PI);
export const SUCROSE_MW = 342.3;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface RcfRpmInput {
  mode: "rpm-to-rcf" | "rcf-to-rpm";
  value: number;
  radiusMaxCm: number;
  radiusMinCm?: number;
}

export interface RcfRpmSuccess {
  ok: true;
  rpm: number;
  rcfMax: number;
  rcfMin: number | null;
  rcfAvg: number | null;
  tableData: TableData;
}

export type RcfRpmResult = RcfRpmSuccess | CalcError;

export function computeRcfRpm(input: RcfRpmInput): RcfRpmResult {
  const { mode, value, radiusMaxCm, radiusMinCm } = input;
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: "Input speed / RCF value must be a finite number > 0." };
  }
  if (!Number.isFinite(radiusMaxCm) || radiusMaxCm <= 0) {
    return { ok: false, error: "Max radius (r_max, cm) must be a finite number > 0." };
  }
  if (radiusMinCm !== undefined) {
    if (!Number.isFinite(radiusMinCm) || radiusMinCm <= 0 || radiusMinCm >= radiusMaxCm) {
      return { ok: false, error: "Min radius (r_min, cm) must satisfy 0 < r_min < r_max." };
    }
  }

  let rpm: number;
  let rcfMax: number;
  if (mode === "rpm-to-rcf") {
    rpm = value;
    rcfMax = RCF_CONST * radiusMaxCm * rpm * rpm;
  } else {
    rcfMax = value;
    rpm = Math.sqrt(rcfMax / (RCF_CONST * radiusMaxCm));
  }

  const rcfMin = radiusMinCm !== undefined ? RCF_CONST * radiusMinCm * rpm * rpm : null;
  const rcfAvg =
    radiusMinCm !== undefined
      ? RCF_CONST * ((radiusMinCm + radiusMaxCm) / 2) * rpm * rpm
      : null;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Rotor Speed", rpm.toFixed(0), "RPM"],
      ["RCF (max)", rcfMax.toFixed(1), "×g"],
      ["RCF (avg)", rcfAvg !== null ? rcfAvg.toFixed(1) : "—", "×g"],
      ["RCF (min)", rcfMin !== null ? rcfMin.toFixed(1) : "—", "×g"],
      ["Radius Range", radiusMinCm !== undefined ? `${radiusMinCm} – ${radiusMaxCm}` : `${radiusMaxCm}`, "cm"],
    ],
  };

  return { ok: true, rpm, rcfMax, rcfMin, rcfAvg, tableData };
}

export interface RotorKFactorInput {
  rpm: number;
  rMinCm: number;
  rMaxCm: number;
  svedbergs?: number;
  refKFactor?: number;
  refTimeMin?: number;
}

export interface RotorKFactorSuccess {
  ok: true;
  kFactor: number;
  pelletTimeHours: number | null;
  pelletTimeMin: number | null;
  convertedTimeMin: number | null;
  tableData: TableData;
}

export type RotorKFactorResult = RotorKFactorSuccess | CalcError;

export function computeRotorKFactor(input: RotorKFactorInput): RotorKFactorResult {
  const { rpm, rMinCm, rMaxCm, svedbergs, refKFactor, refTimeMin } = input;
  if (!Number.isFinite(rpm) || rpm <= 0) {
    return { ok: false, error: "Rotor speed (RPM) must be a finite number > 0." };
  }
  if (!Number.isFinite(rMinCm) || !Number.isFinite(rMaxCm) || rMinCm <= 0 || rMinCm >= rMaxCm) {
    return { ok: false, error: "Radii must satisfy 0 < r_min < r_max (cm)." };
  }
  if (svedbergs !== undefined && (!Number.isFinite(svedbergs) || svedbergs <= 0)) {
    return { ok: false, error: "Sedimentation coefficient (S) must be > 0." };
  }
  if (refKFactor !== undefined && (!Number.isFinite(refKFactor) || refKFactor <= 0)) {
    return { ok: false, error: "Reference k-factor must be > 0." };
  }
  if (refTimeMin !== undefined && (!Number.isFinite(refTimeMin) || refTimeMin <= 0)) {
    return { ok: false, error: "Reference run time (min) must be > 0." };
  }

  const kFactor = (K_FACTOR_CONST * Math.log(rMaxCm / rMinCm)) / (rpm * rpm);
  const pelletTimeHours = svedbergs !== undefined ? kFactor / svedbergs : null;
  const pelletTimeMin = pelletTimeHours !== null ? pelletTimeHours * 60 : null;
  const convertedTimeMin =
    refKFactor !== undefined && refTimeMin !== undefined
      ? refTimeMin * (kFactor / refKFactor)
      : null;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units / Notes"],
    rows: [
      ["Clearing Factor (k)", kFactor.toFixed(2), `${rpm} RPM (${rMinCm}–${rMaxCm} cm)`],
      [
        "Pelleting Time",
        pelletTimeHours !== null ? `${pelletTimeHours.toFixed(2)} h` : "—",
        pelletTimeMin !== null ? `${pelletTimeMin.toFixed(1)} min (${svedbergs} S)` : "Provide S",
      ],
      [
        "Converted Run Time",
        convertedTimeMin !== null ? `${convertedTimeMin.toFixed(1)} min` : "—",
        refKFactor !== undefined ? `From k_ref = ${refKFactor}, t_ref = ${refTimeMin} min` : "Optional",
      ],
    ],
  };

  return { ok: true, kFactor, pelletTimeHours, pelletTimeMin, convertedTimeMin, tableData };
}

export interface SucroseGradientInput {
  percentWW: number;
  finalVolumeMl: number;
}

export interface SucroseGradientSuccess {
  ok: true;
  percentWW: number;
  densityGPerMl: number;
  percentWV: number;
  molarityM: number;
  totalMassG: number;
  sucroseMassG: number;
  waterMassG: number;
  tableData: TableData;
}

export type SucroseGradientResult = SucroseGradientSuccess | CalcError;

export function computeSucroseGradient(input: SucroseGradientInput): SucroseGradientResult {
  const { percentWW, finalVolumeMl } = input;
  if (!Number.isFinite(percentWW) || percentWW < 0 || percentWW > 65) {
    return { ok: false, error: "Sucrose % w/w must be between 0 and 65." };
  }
  if (!Number.isFinite(finalVolumeMl) || finalVolumeMl <= 0) {
    return { ok: false, error: "Final volume (mL) must be a finite number > 0." };
  }

  const w = percentWW;
  // CRC Handbook 20°C sucrose density polynomial
  const densityGPerMl =
    0.99823 + 3.84e-3 * w + 1.48e-5 * w * w + 2.5e-8 * w * w * w;
  const percentWV = w * densityGPerMl;
  const molarityM = (percentWV * 10) / SUCROSE_MW;
  const totalMassG = finalVolumeMl * densityGPerMl;
  const sucroseMassG = totalMassG * (w / 100);
  const waterMassG = totalMassG - sucroseMassG;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Sucrose (% w/w)", w.toFixed(1), "%"],
      ["Density (20°C)", densityGPerMl.toFixed(4), "g/mL"],
      ["Concentration (% w/v)", percentWV.toFixed(2), "g / 100 mL"],
      ["Molarity", molarityM.toFixed(3), "M"],
      ["Sucrose Mass", sucroseMassG.toFixed(2), "g"],
      ["Water Mass", waterMassG.toFixed(2), "g"],
    ],
  };

  return {
    ok: true,
    percentWW: w,
    densityGPerMl,
    percentWV,
    molarityM,
    totalMassG,
    sucroseMassG,
    waterMassG,
    tableData,
  };
}
