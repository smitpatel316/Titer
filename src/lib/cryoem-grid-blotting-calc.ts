// Cryo-EM grid particle density, electron dose & CTF Nyquist sizing
// (Roadmap D4-150).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const AVOGADRO = 6.02214076e23;

export interface ParticleDensityResult {
  particlesPerUm2: number;
  particlesPerHole: number;
  tableData: TableData;
}

export function computeCryoemParticleDensity(input: {
  concMgMl: number;
  mwKda: number;
  iceThicknessNm: number;
  holeDiameterUm?: number;
}): Result<ParticleDensityResult> {
  const { concMgMl, mwKda, iceThicknessNm } = input ?? ({} as never);
  const holeDiameterUm = input?.holeDiameterUm ?? 1.2;
  if ([concMgMl, mwKda, iceThicknessNm, holeDiameterUm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Concentration, MW, ice thickness and hole diameter must be positive." };
  }
  // mol/mL = (mg/mL * 1e-3) / (kDa * 1e3); 1 mL = 1e12 um^3.
  const perUm3 = ((concMgMl * 1e-3) / (mwKda * 1e3)) * AVOGADRO / 1e12;
  const particlesPerUm2 = perUm3 * (iceThicknessNm / 1000);
  const particlesPerHole = particlesPerUm2 * Math.PI * (holeDiameterUm / 2) ** 2;
  const tableData: TableData = {
    columns: ["Cryo-EM particle density", "Value"],
    rows: [
      ["Particles per um^2 of ice", particlesPerUm2.toFixed(1)],
      [`Particles per ${holeDiameterUm} um hole`, particlesPerHole.toFixed(0)],
      ["Ice thickness", `${iceThicknessNm} nm`],
    ],
  };
  if (![particlesPerUm2, particlesPerHole].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, particlesPerUm2, particlesPerHole, tableData };
}

export interface ElectronDoseResult {
  totalDoseEPerA2: number;
  dosePerFrame: number;
  tableData: TableData;
}

export function computeCryoemElectronDose(input: {
  doseRateEPerA2S: number;
  exposureS: number;
  frames?: number;
}): Result<ElectronDoseResult> {
  const { doseRateEPerA2S, exposureS } = input ?? ({} as never);
  const frames = input?.frames ?? 40;
  if ([doseRateEPerA2S, exposureS].some((v) => !Number.isFinite(v) || v <= 0) || !Number.isInteger(frames) || frames < 1) {
    return { ok: false, error: "Dose rate and exposure must be positive; frames a positive integer." };
  }
  const totalDoseEPerA2 = doseRateEPerA2S * exposureS;
  const dosePerFrame = totalDoseEPerA2 / frames;
  const tableData: TableData = {
    columns: ["Cryo-EM electron dose", "Value"],
    rows: [
      ["Total dose", `${totalDoseEPerA2.toFixed(1)} e-/A^2`],
      ["Dose per frame", `${dosePerFrame.toFixed(2)} e-/A^2`],
      ["Frames", String(frames)],
    ],
  };
  if (![totalDoseEPerA2, dosePerFrame].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, totalDoseEPerA2, dosePerFrame, tableData };
}

export interface CtfNyquistResult {
  nyquistA: number;
  magnification: number;
  samplingMargin: number;
  tableData: TableData;
}

export function computeCtfNyquistPixel(input: {
  pixelSizeA: number;
  targetResolutionA: number;
  detectorPixelUm?: number;
}): Result<CtfNyquistResult> {
  const { pixelSizeA, targetResolutionA } = input ?? ({} as never);
  const detectorPixelUm = input?.detectorPixelUm ?? 5;
  if ([pixelSizeA, targetResolutionA, detectorPixelUm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Pixel size, target resolution and detector pixel must be positive." };
  }
  const nyquistA = 2 * pixelSizeA;
  const magnification = (detectorPixelUm * 1e4) / pixelSizeA; // um -> A
  const samplingMargin = targetResolutionA / nyquistA;
  const tableData: TableData = {
    columns: ["CTF Nyquist sampling", "Value"],
    rows: [
      ["Nyquist resolution", `${nyquistA.toFixed(2)} A`],
      ["Magnification for detector pixel", `${Math.round(magnification).toLocaleString("en-US")}x`],
      ["Sampling margin (target / Nyquist)", samplingMargin.toFixed(2)],
      ["Verdict", samplingMargin >= 1 ? "Target is sampled" : "Target is beyond Nyquist"],
    ],
  };
  if (![nyquistA, magnification, samplingMargin].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, nyquistA, magnification, samplingMargin, tableData };
}
