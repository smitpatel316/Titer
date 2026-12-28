// Analytical Ultracentrifugation (AUC): s20,w, Svedberg MW & Frictional Ratio (Roadmap D4-83).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

const RHO_20W = 0.9982; // g/mL
const ETA_20W_CP = 1.002; // cP
const R_GAS = 8.314462618; // J/(mol·K)
const K_B = 1.380649e-23; // J/K
const N_A = 6.02214076e23; // mol^-1

export type S20wResult =
  | {
      ok: true;
      s20wS: number;
      correctionFactor: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeS20wCorrection(input: {
  sObsS: number;
  bufferDensityGMl: number;
  bufferViscCp: number;
  vbarMlG?: number;
}): S20wResult {
  const { sObsS, bufferDensityGMl, bufferViscCp, vbarMlG = 0.73 } = input;
  if (![sObsS, bufferDensityGMl, bufferViscCp, vbarMlG].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "s_obs, buffer density, viscosity, and v̄ must be finite and > 0." };
  }
  const buoyWater = 1 - vbarMlG * RHO_20W;
  const buoyBuf = 1 - vbarMlG * bufferDensityGMl;
  if (!(buoyWater > 0 && buoyBuf > 0)) {
    return { ok: false, error: "Buoyancy factor (1 − v̄·ρ) must be positive in both buffer and water." };
  }
  const correctionFactor = (buoyWater / buoyBuf) * (bufferViscCp / ETA_20W_CP);
  const s20wS = sObsS * correctionFactor;

    if (![s20wS, correctionFactor].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    s20wS,
    correctionFactor,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Standard s₂₀,w", s20wS.toFixed(3), "S"],
        ["Correction Factor", correctionFactor.toFixed(4), "s₂₀,w / s_obs"],
      ],
    },
  };
}

export type SvedbergMwResult =
  | {
      ok: true;
      mwKda: number;
      stokesRadiusNm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSvedbergMw(input: {
  s20wS: number;
  d20wFick: number;
  vbarMlG?: number;
  tempC?: number;
}): SvedbergMwResult {
  const { s20wS, d20wFick, vbarMlG = 0.73, tempC = 20 } = input;
  if (![s20wS, d20wFick, vbarMlG, tempC].every(Number.isFinite)) {
    return { ok: false, error: "All Svedberg inputs must be finite numbers." };
  }
  if (s20wS <= 0 || d20wFick <= 0 || vbarMlG <= 0 || tempC <= -273.15) {
    return { ok: false, error: "s20,w, D20,w, and v̄ must be > 0; T > −273.15 °C." };
  }
  const buoy = 1 - vbarMlG * RHO_20W;
  if (!(buoy > 0)) return { ok: false, error: "Buoyancy factor (1 − v̄·ρ₂₀,w) must be > 0." };
  const T = tempC + 273.15;
  const sSi = s20wS * 1e-13;
  const dSi = d20wFick * 1e-11; // 1 Fick = 1e-7 cm^2/s = 1e-11 m^2/s
  const mwKda = (sSi * R_GAS * T) / (dSi * buoy); // kg/mol == kDa
  const stokesRadiusNm = ((K_B * T) / (6 * Math.PI * (ETA_20W_CP * 1e-3) * dSi)) * 1e9;

    if (![mwKda, stokesRadiusNm].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    mwKda,
    stokesRadiusNm,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Svedberg MW", mwKda.toFixed(2), "kDa"],
        ["Stokes Radius (Rs)", stokesRadiusNm.toFixed(2), "nm"],
      ],
    },
  };
}

export type FrictionalRatioResult =
  | {
      ok: true;
      r0Nm: number;
      sMaxS: number;
      frictionalRatio: number;
      shapeClass: string;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeFrictionalRatio(input: {
  mwKda: number;
  s20wS: number;
  vbarMlG?: number;
}): FrictionalRatioResult {
  const { mwKda, s20wS, vbarMlG = 0.73 } = input;
  if (![mwKda, s20wS, vbarMlG].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "MW, s₂₀,w, and v̄ must be finite and > 0." };
  }
  const buoy = 1 - vbarMlG * RHO_20W;
  if (!(buoy > 0)) return { ok: false, error: "Buoyancy factor (1 − v̄·ρ₂₀,w) must be > 0." };

  const massKg = mwKda / N_A; // 1 kDa = 1 kg/mol
  const vbarSi = vbarMlG * 1e-3; // m^3/kg
  const volM3 = massKg * vbarSi;
  const r0M = Math.cbrt((3 * volM3) / (4 * Math.PI));
  const r0Nm = r0M * 1e9;
  const sMaxS = ((massKg * buoy) / (6 * Math.PI * (ETA_20W_CP * 1e-3) * r0M)) * 1e13;
  const frictionalRatio = sMaxS / s20wS;
  const shapeClass =
    frictionalRatio < 1.0
      ? "Check MW / s₂₀,w (< 1.0)"
      : frictionalRatio <= 1.35
        ? "Compact globular"
        : frictionalRatio <= 1.7
          ? "Moderately elongated"
          : "Extended / disordered";

    if (![r0Nm, sMaxS, frictionalRatio].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    r0Nm,
    sMaxS,
    frictionalRatio,
    shapeClass,
    tableData: {
      columns: ["Metric", "Value", "Units / Class"],
      rows: [
        ["Frictional Ratio (f/f₀)", frictionalRatio.toFixed(2), shapeClass],
        ["Anhydrous Sphere R₀", r0Nm.toFixed(2), "nm"],
        ["Theoretical s_max", sMaxS.toFixed(2), "S"],
      ],
    },
  };
}
