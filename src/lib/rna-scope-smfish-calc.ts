// RNAscope / smFISH probe mix, H-score & Nyquist z-step (Roadmap D4-270).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RnaScopeMixResult {
  totalUl: number;
  c2Ul: number;
  c1Ul: number;
  tableData: TableData;
}

export function computeRnaScopeProbeMix(input: {
  slides: number;
  volPerSlideUl?: number;
  c2Dilution?: number;
  overagePct?: number;
}): Result<RnaScopeMixResult> {
  const slides = input?.slides;
  const volPerSlideUl = input?.volPerSlideUl ?? 100;
  const c2Dilution = input?.c2Dilution ?? 50;
  const overagePct = input?.overagePct ?? 10;
  if (
    !Number.isFinite(slides) || slides <= 0 || !Number.isInteger(slides) ||
    !Number.isFinite(volPerSlideUl) || volPerSlideUl <= 0 ||
    !Number.isFinite(c2Dilution) || c2Dilution <= 1 ||
    !Number.isFinite(overagePct) || overagePct < 0
  ) {
    return { ok: false, error: "Require slides/volume > 0, C2 dilution > 1, and overage >= 0%." };
  }
  const totalUl = slides * volPerSlideUl * (1 + overagePct / 100);
  const c2Ul = totalUl / c2Dilution;
  const c1Ul = totalUl - c2Ul;
  const tableData: TableData = {
    columns: ["RNAscope Probe Mix", "Value"],
    rows: [
      ["Total Volume (+overage)", `${totalUl.toFixed(1)} µL`],
      [`C2 Probe (1:${c2Dilution})`, `${c2Ul.toFixed(1)} µL`],
      ["C1 Probe / Diluent", `${c1Ul.toFixed(1)} µL`],
    ],
  };
  return finiteOk({ ok: true, totalUl, c2Ul, c1Ul, tableData });
}

export interface RnaScopeHScoreResult {
  hScore: number;
  sumPct: number;
  tableData: TableData;
}

export function computeRnaScopeHScore(input: {
  pctBin0: number;
  pctBin1: number;
  pctBin2: number;
  pctBin3: number;
  pctBin4: number;
}): Result<RnaScopeHScoreResult> {
  const { pctBin0, pctBin1, pctBin2, pctBin3, pctBin4 } = input ?? {};
  const bins = [pctBin0, pctBin1, pctBin2, pctBin3, pctBin4];
  if (!bins.every(Number.isFinite) || bins.some((v) => v < 0)) {
    return { ok: false, error: "All ACD cell-bin percentages must be finite and >= 0." };
  }
  const sumPct = bins.reduce((s, v) => s + v, 0);
  if (Math.abs(sumPct - 100) > 1) {
    return { ok: false, error: `Percentages must sum to 100% (got ${sumPct.toFixed(1)}%).` };
  }
  const hScore = 1 * pctBin1 + 2 * pctBin2 + 3 * pctBin3 + 4 * pctBin4;
  const tableData: TableData = {
    columns: ["RNAscope ACD H-Score (0–400)", "Value"],
    rows: [
      ["Bins 0/1/2/3/4 (%)", bins.map((v) => v.toFixed(0)).join(" / ")],
      ["H-Score", hScore.toFixed(1)],
    ],
  };
  return finiteOk({ ok: true, hScore, sumPct, tableData });
}

export interface RnaScopeNyquistResult {
  axialResNm: number;
  nyquistStepNm: number;
  tableData: TableData;
}

export function computeRnaScopeNyquistZ(input: {
  wavelengthNm?: number;
  na?: number;
  ri?: number;
}): Result<RnaScopeNyquistResult> {
  const wavelengthNm = input?.wavelengthNm ?? 550;
  const na = input?.na ?? 1.4;
  const ri = input?.ri ?? 1.515;
  if (![wavelengthNm, na, ri].every(Number.isFinite) || wavelengthNm <= 0 || na <= 0 || ri <= 0 || na > ri) {
    return { ok: false, error: "Require positive wavelength/NA/RI with NA <= RI." };
  }
  const axialResNm = (2 * wavelengthNm * ri) / (na * na);
  const nyquistStepNm = axialResNm / 2.3;
  const tableData: TableData = {
    columns: ["smFISH Z-Stack Nyquist", "Value"],
    rows: [
      ["Axial Resolution (d_z)", `${axialResNm.toFixed(1)} nm`],
      ["Nyquist Z-Step (d_z / 2.3)", `${nyquistStepNm.toFixed(1)} nm`],
    ],
  };
  return finiteOk({ ok: true, axialResNm, nyquistStepNm, tableData });
}
