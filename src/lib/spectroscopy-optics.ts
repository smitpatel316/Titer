// Fluorescence FRET, Microscopy Resolution / Nyquist & Fluorophore DOL Calculator (Roadmap D4-19).
import type { TableData } from "../store/types";

export interface FretPreset {
  id: string;
  label: string;
  r0Nm: number;
}

export const FRET_PRESETS: readonly FretPreset[] = [
  { id: "cfp-yfp", label: "CFP–YFP", r0Nm: 4.9 },
  { id: "mtq2-mvenus", label: "mTurquoise2–mVenus", r0Nm: 5.8 },
  { id: "egfp-mcherry", label: "EGFP–mCherry", r0Nm: 5.1 },
  { id: "af488-af555", label: "Alexa 488–Alexa 555", r0Nm: 7.0 },
  { id: "cy3-cy5", label: "Cy3–Cy5", r0Nm: 5.4 },
];

export type FretInput =
  | { mode: "distance"; rNm: number; r0Nm: number }
  | { mode: "photobleach"; donorPre: number; donorPost: number; r0Nm: number };

export interface FretResult {
  mode: "distance" | "photobleach";
  efficiency: number;
  efficiencyPct: number;
  distanceNm: number;
  r0Nm: number;
  warnings: string[];
  table: TableData;
}

export function computeFret(input: FretInput): FretResult | { error: string } {
  if (!Number.isFinite(input.r0Nm) || input.r0Nm <= 0) {
    return { error: "Förster radius (R0) must be a positive finite number." };
  }

  let efficiency: number;
  let distanceNm: number;
  const warnings: string[] = [];

  if (input.mode === "distance") {
    if (!Number.isFinite(input.rNm) || input.rNm <= 0) {
      return { error: "Donor–acceptor distance (r) must be a positive finite number." };
    }
    const ratio6 = Math.pow(input.rNm / input.r0Nm, 6);
    efficiency = 1 / (1 + ratio6);
    distanceNm = input.rNm;
  } else {
    if (!Number.isFinite(input.donorPre) || !Number.isFinite(input.donorPost)) {
      return { error: "Pre- and post-bleach intensities must be finite numbers." };
    }
    if (input.donorPre < 0 || input.donorPost <= 0 || input.donorPost <= input.donorPre) {
      return { error: "Acceptor photobleaching requires 0 <= F_pre < F_post." };
    }
    efficiency = 1 - input.donorPre / input.donorPost;
    if (efficiency >= 1) {
      distanceNm = 0;
      warnings.push("Efficiency is 100%; fluorophore distance approaches 0 nm.");
    } else {
      distanceNm = input.r0Nm * Math.pow((1 - efficiency) / efficiency, 1 / 6);
    }
  }

  const ratio = distanceNm / input.r0Nm;
  if (ratio < 0.5 || ratio > 1.5) {
    warnings.push("r / R0 is outside [0.5, 1.5]; FRET sensitivity drops steeply in this regime.");
  }

  const efficiencyPct = efficiency * 100;
  const table: TableData = {
    columns: ["Metric", "Value", "Units"],
    rows: [
      ["Mode", input.mode === "distance" ? "Distance → Efficiency" : "Acceptor Photobleach", "—"],
      ["Förster Radius (R0)", input.r0Nm.toFixed(2), "nm"],
      ["FRET Efficiency (E)", efficiencyPct.toFixed(2), "%"],
      ["Donor–Acceptor Distance (r)", distanceNm.toFixed(2), "nm"],
      ["Normalized Distance (r/R0)", ratio.toFixed(3), "—"],
      ...warnings.map((w) => ["Warning", w, "—"]),
    ],
  };

  return {
    mode: input.mode,
    efficiency,
    efficiencyPct,
    distanceNm,
    r0Nm: input.r0Nm,
    warnings,
    table,
  };
}

export interface MicroscopyResolutionInput {
  wavelengthNm: number;
  na: number;
  refractiveIndex: number;
  modality: "widefield" | "confocal";
}

export interface MicroscopyResolutionResult {
  abbeLateralNm: number;
  rayleighLateralNm: number;
  axialResolutionNm: number;
  halfAngleDeg: number;
  nyquistLateralNm: number;
  nyquistAxialNm: number;
  table: TableData;
}

export function computeMicroscopyResolution(
  input: MicroscopyResolutionInput,
): MicroscopyResolutionResult | { error: string } {
  const { wavelengthNm, na, refractiveIndex, modality } = input;
  if (!Number.isFinite(wavelengthNm) || wavelengthNm <= 0) {
    return { error: "Wavelength (λ) must be a positive finite number." };
  }
  if (!Number.isFinite(na) || na <= 0) {
    return { error: "Numerical aperture (NA) must be a positive finite number." };
  }
  if (!Number.isFinite(refractiveIndex) || refractiveIndex <= 0) {
    return { error: "Refractive index (n) must be a positive finite number." };
  }
  if (modality !== "widefield" && modality !== "confocal") {
    return { error: `Unknown modality "${String(modality)}"; use "widefield" or "confocal".` };
  }
  if (na >= refractiveIndex) {
    return { error: "Numerical aperture (NA) must be less than the immersion medium refractive index." };
  }

  const alphaRad = Math.asin(na / refractiveIndex);
  const halfAngleDeg = alphaRad * (180 / Math.PI);
  const abbeLateralNm = wavelengthNm / (2 * na);
  const rayleighLateralNm = ((modality === "confocal" ? 0.44 : 0.61) * wavelengthNm) / na;
  // Axial FWHM: 0.88λ/(n − √(n²−NA²)) widefield, 0.64λ/(n − √(n²−NA²))
  // confocal — not the Rayleigh-style 2.0λn/NA² previously labelled FWHM (C12).
  const axialDenom = refractiveIndex - Math.sqrt(refractiveIndex ** 2 - na ** 2);
  const axialResolutionNm = ((modality === "confocal" ? 0.64 : 0.88) * wavelengthNm) / axialDenom;
  const nyquistLateralNm = wavelengthNm / ((modality === "confocal" ? 8 : 4) * na);
  const nyquistAxialNm =
    wavelengthNm / ((modality === "confocal" ? 4 : 2) * refractiveIndex * (1 - Math.cos(alphaRad)));

  const table: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Modality", modality === "confocal" ? "Confocal" : "Widefield", "—"],
      ["Emission Wavelength (λ)", wavelengthNm.toFixed(1), "nm"],
      ["Numerical Aperture (NA)", na.toFixed(2), "—"],
      ["Refractive Index (n)", refractiveIndex.toFixed(3), "—"],
      ["Abbe Lateral Limit", abbeLateralNm.toFixed(1), "nm"],
      ["Rayleigh Lateral Limit", rayleighLateralNm.toFixed(1), "nm"],
      ["Axial Resolution (FWHM z)", axialResolutionNm.toFixed(1), "nm"],
      ["Collection Half-Angle (α)", halfAngleDeg.toFixed(1), "deg"],
      ["Nyquist Lateral Pixel Size", nyquistLateralNm.toFixed(1), "nm"],
      ["Nyquist Axial Z-Step", nyquistAxialNm.toFixed(1), "nm"],
    ],
  };

  return {
    abbeLateralNm,
    rayleighLateralNm,
    axialResolutionNm,
    halfAngleDeg,
    nyquistLateralNm,
    nyquistAxialNm,
    table,
  };
}

export interface DegreeOfLabelingInput {
  a280: number;
  aDye: number;
  proteinExtinctionM: number;
  dyeExtinctionM: number;
  cf280: number;
  pathLengthCm?: number;
}

export type DolAssessment =
  "Under-labeled" | "Optimal (2–6)" | "Moderate (1–<2 or >6–8)" | "Over-labeled (quenching risk)";

export interface DegreeOfLabelingResult {
  a280Corrected: number;
  proteinMicroMolar: number;
  dyeMicroMolar: number;
  dol: number;
  assessment: DolAssessment;
  table: TableData;
}

export function computeDegreeOfLabeling(input: DegreeOfLabelingInput): DegreeOfLabelingResult | { error: string } {
  const pathLengthCm = input.pathLengthCm ?? 1;
  if (
    !Number.isFinite(input.a280) ||
    !Number.isFinite(input.aDye) ||
    !Number.isFinite(input.proteinExtinctionM) ||
    !Number.isFinite(input.dyeExtinctionM) ||
    !Number.isFinite(input.cf280) ||
    !Number.isFinite(pathLengthCm)
  ) {
    return { error: "All DOL inputs must be finite numbers." };
  }
  if (input.a280 <= 0) return { error: "A280 must be greater than 0." };
  if (input.aDye < 0) return { error: "A_dye cannot be negative." };
  if (input.proteinExtinctionM <= 0 || input.dyeExtinctionM <= 0) {
    return { error: "Molar extinction coefficients must be positive." };
  }
  if (input.cf280 < 0) return { error: "Correction factor (CF280) cannot be negative." };
  if (pathLengthCm <= 0) return { error: "Path length must be positive." };

  const a280Corrected = input.a280 - input.aDye * input.cf280;
  if (a280Corrected <= 0) {
    return { error: "Corrected A280 (A280 - A_dye * CF280) must be positive." };
  }

  const proteinM = a280Corrected / (input.proteinExtinctionM * pathLengthCm);
  const dyeM = input.aDye / (input.dyeExtinctionM * pathLengthCm);
  const dol = dyeM / proteinM;

  let assessment: DolAssessment;
  if (dol < 1) {
    assessment = "Under-labeled";
  } else if (dol >= 2 && dol <= 6) {
    assessment = "Optimal (2–6)";
  } else if (dol > 8) {
    assessment = "Over-labeled (quenching risk)";
  } else {
    assessment = "Moderate (1–<2 or >6–8)";
  }

  const proteinMicroMolar = proteinM * 1e6;
  const dyeMicroMolar = dyeM * 1e6;

  const table: TableData = {
    columns: ["Metric", "Value", "Units"],
    rows: [
      ["Corrected A280", a280Corrected.toFixed(4), "AU"],
      ["Protein Concentration", proteinMicroMolar.toFixed(3), "µM"],
      ["Dye Concentration", dyeMicroMolar.toFixed(3), "µM"],
      ["Degree of Labeling (DOL)", dol.toFixed(2), "mol/mol"],
      ["Assessment", assessment, "—"],
    ],
  };

  return {
    a280Corrected,
    proteinMicroMolar,
    dyeMicroMolar,
    dol,
    assessment,
    table,
  };
}
