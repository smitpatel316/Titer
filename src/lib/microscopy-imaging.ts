// Microscopy Resolution, Nyquist Camera Sampling & Photon SNR (Roadmap D4-27).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export type OpticalModality = "widefield" | "confocal";

export interface OpticalResolutionInput {
  modality: OpticalModality;
  wavelengthNm: number;
  na: number;
  refractiveIndex: number;
}

export interface OpticalResolutionSuccess {
  ok: true;
  modality: OpticalModality;
  abbeXyNm: number;
  rayleighXyNm: number;
  axialZNm: number;
  nyquistXyNm: number;
  nyquistZNm: number;
  tableData: TableData;
}

export type OpticalResolutionResult = OpticalResolutionSuccess | CalcError;

export function computeOpticalResolution(input: OpticalResolutionInput): OpticalResolutionResult {
  const { modality, wavelengthNm, na, refractiveIndex } = input;
  if (!Number.isFinite(wavelengthNm) || wavelengthNm <= 0) {
    return { ok: false, error: "Wavelength (nm) must be > 0." };
  }
  if (!Number.isFinite(na) || na <= 0) {
    return { ok: false, error: "Numerical aperture (NA) must be > 0." };
  }
  if (!Number.isFinite(refractiveIndex) || refractiveIndex < 1) {
    return { ok: false, error: "Refractive index (n) must be >= 1.0." };
  }
  if (na > refractiveIndex) {
    return { ok: false, error: `NA (${na}) cannot exceed immersion refractive index n (${refractiveIndex}).` };
  }

  let abbeXyNm: number;
  let rayleighXyNm: number;
  let axialZNm: number;
  if (modality === "widefield") {
    abbeXyNm = wavelengthNm / (2 * na);
    rayleighXyNm = (0.61 * wavelengthNm) / na;
    axialZNm = (2 * wavelengthNm * refractiveIndex) / (na * na);
  } else {
    abbeXyNm = (0.4 * wavelengthNm) / na;
    rayleighXyNm = (0.4 * wavelengthNm) / na;
    axialZNm = (1.4 * wavelengthNm * refractiveIndex) / (na * na);
  }

  const nyquistXyNm = abbeXyNm / 2;
  const nyquistZNm = axialZNm / 2;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Modality", modality === "widefield" ? "Widefield" : "Confocal", `λ=${wavelengthNm} nm, NA=${na}, n=${refractiveIndex}`],
      ["Lateral Abbe (XY)", abbeXyNm.toFixed(1), "nm"],
      ["Lateral Rayleigh (XY)", rayleighXyNm.toFixed(1), "nm"],
      ["Axial Resolution (Z)", axialZNm.toFixed(1), "nm"],
      ["Nyquist Lateral Pixel", nyquistXyNm.toFixed(1), "nm / pixel"],
      ["Nyquist Axial Step", nyquistZNm.toFixed(1), "nm / z-slice"],
    ],
  };

  return { ok: true, modality, abbeXyNm, rayleighXyNm, axialZNm, nyquistXyNm, nyquistZNm, tableData };
}

export interface CameraSamplingInput {
  cameraPixelUm: number;
  objectiveMag: number;
  tubeLensFactor: number;
  sensorWidthPx: number;
  sensorHeightPx: number;
  targetNyquistNm: number;
}

export interface CameraSamplingSuccess {
  ok: true;
  totalMag: number;
  effectivePixelNm: number;
  fovWidthUm: number;
  fovHeightUm: number;
  status: "Undersampled" | "Optimal Nyquist" | "Oversampled";
  tableData: TableData;
}

export type CameraSamplingResult = CameraSamplingSuccess | CalcError;

export function computeCameraSampling(input: CameraSamplingInput): CameraSamplingResult {
  const {
    cameraPixelUm,
    objectiveMag,
    tubeLensFactor,
    sensorWidthPx,
    sensorHeightPx,
    targetNyquistNm,
  } = input;
  const fields: [string, number][] = [
    ["Camera pixel (µm)", cameraPixelUm],
    ["Objective mag", objectiveMag],
    ["Tube lens factor", tubeLensFactor],
    ["Sensor width (px)", sensorWidthPx],
    ["Sensor height (px)", sensorHeightPx],
    ["Target Nyquist (nm)", targetNyquistNm],
  ];
  for (const [label, v] of fields) {
    if (!Number.isFinite(v) || v <= 0) {
      return { ok: false, error: `${label} must be > 0.` };
    }
  }

  const totalMag = objectiveMag * tubeLensFactor;
  const effectivePixelNm = (cameraPixelUm * 1000) / totalMag;
  const fovWidthUm = (sensorWidthPx * effectivePixelNm) / 1000;
  const fovHeightUm = (sensorHeightPx * effectivePixelNm) / 1000;

  let status: CameraSamplingSuccess["status"] = "Optimal Nyquist";
  if (effectivePixelNm > targetNyquistNm * 1.05) {
    status = "Undersampled";
  } else if (effectivePixelNm < targetNyquistNm * 0.45) {
    status = "Oversampled";
  }

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Units"],
    rows: [
      ["Total Magnification", `${totalMag.toFixed(1)}×`, `${objectiveMag}× × ${tubeLensFactor}×`],
      ["Effective Pixel Size", effectivePixelNm.toFixed(1), "nm / pixel"],
      ["Field of View", `${fovWidthUm.toFixed(1)} × ${fovHeightUm.toFixed(1)}`, "µm"],
      ["Sampling Verdict", status, `Target Nyquist ${targetNyquistNm.toFixed(1)} nm`],
    ],
  };

  return { ok: true, totalMag, effectivePixelNm, fovWidthUm, fovHeightUm, status, tableData };
}

export interface ImageSnrInput {
  signalPhotons: number;
  backgroundPhotons: number;
  quantumEfficiency: number;
  readNoiseE: number;
  darkCurrentEPerSec: number;
  exposureSec: number;
}

export interface ImageSnrSuccess {
  ok: true;
  signalE: number;
  bgE: number;
  darkE: number;
  totalNoiseE: number;
  snr: number;
  snrDb: number;
  roseCriterionMet: boolean;
  tableData: TableData;
}

export type ImageSnrResult = ImageSnrSuccess | CalcError;

export function computeImageSnr(input: ImageSnrInput): ImageSnrResult {
  const {
    signalPhotons,
    backgroundPhotons,
    quantumEfficiency,
    readNoiseE,
    darkCurrentEPerSec,
    exposureSec,
  } = input;
  if (!Number.isFinite(signalPhotons) || signalPhotons <= 0) {
    return { ok: false, error: "Signal photons must be > 0." };
  }
  if (!Number.isFinite(backgroundPhotons) || backgroundPhotons < 0) {
    return { ok: false, error: "Background photons must be >= 0." };
  }
  if (!Number.isFinite(quantumEfficiency) || quantumEfficiency <= 0 || quantumEfficiency > 1) {
    return { ok: false, error: "Quantum efficiency (QE) must be in (0, 1]." };
  }
  if (!Number.isFinite(readNoiseE) || readNoiseE < 0) {
    return { ok: false, error: "Read noise (e⁻) must be >= 0." };
  }
  if (!Number.isFinite(darkCurrentEPerSec) || darkCurrentEPerSec < 0) {
    return { ok: false, error: "Dark current (e⁻/s) must be >= 0." };
  }
  if (!Number.isFinite(exposureSec) || exposureSec <= 0) {
    return { ok: false, error: "Exposure time (s) must be > 0." };
  }

  const signalE = signalPhotons * quantumEfficiency;
  const bgE = backgroundPhotons * quantumEfficiency;
  const darkE = darkCurrentEPerSec * exposureSec;
  const totalNoiseE = Math.sqrt(signalE + bgE + darkE + readNoiseE * readNoiseE);
  const snr = signalE / totalNoiseE;
  const snrDb = 20 * Math.log10(snr);
  const roseCriterionMet = snr >= 5;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Units / Notes"],
    rows: [
      ["Signal", signalE.toFixed(2), "e⁻"],
      ["Background", bgE.toFixed(2), "e⁻"],
      ["Dark Charge", darkE.toFixed(3), "e⁻"],
      ["Total Noise", totalNoiseE.toFixed(3), "e⁻ RMS"],
      ["SNR", snr.toFixed(2), `${snrDb.toFixed(2)} dB`],
      ["Rose Criterion (SNR ≥ 5)", roseCriterionMet ? "Met" : "Below Rose (<5)", "Detectability"],
    ],
  };

  return { ok: true, signalE, bgE, darkE, totalNoiseE, snr, snrDb, roseCriterionMet, tableData };
}
