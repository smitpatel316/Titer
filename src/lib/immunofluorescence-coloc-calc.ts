// Confocal immunofluorescence Airy pinhole, Nyquist sampling & Manders overlap (Roadmap D4-230).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface AiryPinholeResult {
  airyDiameterObjectNm: number;
  pinholeBackProjectedUm: number;
  tableData: TableData;
}

export function computeAiryPinholeUm(input: {
  wavelengthEmNm: number;
  na: number;
  magnification?: number;
  airyUnits?: number;
}): Result<AiryPinholeResult> {
  const wavelengthEmNm = input?.wavelengthEmNm;
  const na = input?.na;
  const magnification = input?.magnification ?? 63;
  const airyUnits = input?.airyUnits ?? 1;
  if ([wavelengthEmNm, na, magnification, airyUnits].some((v) => !Number.isFinite(v) || v <= 0) || na >= 1.7) {
    return { ok: false, error: "Require positive wavelength/magnification/AU and NA in (0, 1.7)." };
  }
  const airyDiameterObjectNm = (1.22 * wavelengthEmNm) / na;
  const pinholeBackProjectedUm = (airyDiameterObjectNm * magnification * airyUnits) / 1000;

  const tableData: TableData = {
    columns: ["Confocal Airy Pinhole", "Value"],
    rows: [
      ["1 AU Diameter (object plane)", `${airyDiameterObjectNm.toFixed(1)} nm`],
      [`Physical Pinhole (${airyUnits} AU, ${magnification}×)`, `${pinholeBackProjectedUm.toFixed(1)} µm`],
    ],
  };

  return finiteOk({ ok: true, airyDiameterObjectNm, pinholeBackProjectedUm, tableData });
}

export interface NyquistPixelResult {
  rayleighLimitNm: number;
  nyquistPixelNm: number;
  tableData: TableData;
}

export function computeNyquistPixelNm(input: {
  wavelengthEmNm: number;
  na: number;
  oversampling?: number;
}): Result<NyquistPixelResult> {
  const wavelengthEmNm = input?.wavelengthEmNm;
  const na = input?.na;
  const oversampling = input?.oversampling ?? 2.3;
  if ([wavelengthEmNm, na, oversampling].some((v) => !Number.isFinite(v) || v <= 0) || na >= 1.7 || oversampling < 2) {
    return { ok: false, error: "Require valid wavelength, NA in (0, 1.7), and oversampling >= 2." };
  }
  const rayleighLimitNm = (0.61 * wavelengthEmNm) / na;
  const nyquistPixelNm = rayleighLimitNm / oversampling;

  const tableData: TableData = {
    columns: ["Nyquist Lateral Sampling", "Value"],
    rows: [
      ["Rayleigh Lateral Resolution", `${rayleighLimitNm.toFixed(1)} nm`],
      [`Max Recommended Pixel Size (÷${oversampling})`, `${nyquistPixelNm.toFixed(1)} nm`],
    ],
  };

  return finiteOk({ ok: true, rayleighLimitNm, nyquistPixelNm, tableData });
}

export interface MandersOverlapResult {
  m1: number;
  m2: number;
  tableData: TableData;
}

export function computeMandersOverlap(input: {
  sumCh1Coloc: number;
  sumCh1Total: number;
  sumCh2Coloc: number;
  sumCh2Total: number;
}): Result<MandersOverlapResult> {
  const { sumCh1Coloc, sumCh1Total, sumCh2Coloc, sumCh2Total } = input ?? {};
  if ([sumCh1Coloc, sumCh1Total, sumCh2Coloc, sumCh2Total].some((v) => !Number.isFinite(v) || v < 0) ||
      sumCh1Total <= 0 || sumCh2Total <= 0 || sumCh1Coloc > sumCh1Total || sumCh2Coloc > sumCh2Total) {
    return { ok: false, error: "Require total intensities > 0 and 0 <= coloc sum <= total sum." };
  }
  const m1 = sumCh1Coloc / sumCh1Total;
  const m2 = sumCh2Coloc / sumCh2Total;

  const tableData: TableData = {
    columns: ["Manders Colocalization", "Value"],
    rows: [
      ["M₁ (Ch1 overlapping Ch2)", m1.toFixed(4)],
      ["M₂ (Ch2 overlapping Ch1)", m2.toFixed(4)],
    ],
  };

  return finiteOk({ ok: true, m1, m2, tableData });
}
