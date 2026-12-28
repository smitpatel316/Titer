// Transdermal Fick Flux Jss, Potts-Guy Kp & Lag-Time Diffusivity (Roadmap D4-131).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FickFluxResult {
  fluxJss: number;
  kpCmH: number;
  dailyDeliveryMg: number;
  tableData: TableData;
}

export function computeFickSteadyFlux(input: {
  amountSlopeMgH: number;
  areaCm2: number;
  donorConcMgMl: number;
}): Result<FickFluxResult> {
  const { amountSlopeMgH, areaCm2, donorConcMgMl } = input ?? {};
  if ([amountSlopeMgH, areaCm2, donorConcMgMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Slope, area, and donor concentration must be positive." };
  }
  const fluxJss = amountSlopeMgH / areaCm2;
  const kpCmH = fluxJss / donorConcMgMl;
  const dailyDeliveryMg = amountSlopeMgH * 24;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Steady-state flux J_ss", `${fluxJss.toFixed(4)} mg/(cm²·h)`],
      ["Permeability K_p", `${kpCmH.toFixed(5)} cm/h`],
      ["24-h delivery", `${dailyDeliveryMg.toFixed(2)} mg`],
    ],
  };
  return { ok: true, fluxJss, kpCmH, dailyDeliveryMg, tableData };
}

export interface PottsGuyResult {
  logKpCmH: number;
  kpCmH: number;
  predictedMaxFluxUgCm2H: number;
  tableData: TableData;
}

export function computePottsGuyKp(input: {
  mwDa: number;
  logP: number;
  satSolubilityMgMl: number;
}): Result<PottsGuyResult> {
  const { mwDa, logP, satSolubilityMgMl } = input ?? {};
  if (!Number.isFinite(mwDa) || mwDa <= 0 || !Number.isFinite(logP) || !Number.isFinite(satSolubilityMgMl) || satSolubilityMgMl <= 0) {
    return { ok: false, error: "Require positive MW and solubility, and finite logP." };
  }
  // Potts-Guy (1992): log10(Kp [cm/h]) = -2.72 + 0.71 * logP - 0.0061 * MW
  const logKpCmH = -2.72 + 0.71 * logP - 0.0061 * mwDa;
  const kpCmH = Math.pow(10, logKpCmH);
  const predictedMaxFluxUgCm2H = kpCmH * satSolubilityMgMl * 1000;
  const tableData: TableData = {
    columns: ["Potts-Guy Estimate", "Value"],
    rows: [
      ["log10(K_p [cm/h])", logKpCmH.toFixed(3)],
      ["K_p (cm/h)", kpCmH.toExponential(3)],
      ["Max flux J_max (µg/cm²/h)", predictedMaxFluxUgCm2H.toFixed(3)],
    ],
  };
  return { ok: true, logKpCmH, kpCmH, predictedMaxFluxUgCm2H, tableData };
}

export interface LagTimeDiffusivityResult {
  diffusivityCm2H: number;
  partitionK: number;
  tableData: TableData;
}

export function computeLagTimeDiffusivity(input: {
  thicknessCm: number;
  lagTimeH: number;
  kpCmH: number;
}): Result<LagTimeDiffusivityResult> {
  const { thicknessCm, lagTimeH, kpCmH } = input ?? {};
  if ([thicknessCm, lagTimeH, kpCmH].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Thickness, lag time, and Kp must be positive finite numbers." };
  }
  const diffusivityCm2H = (thicknessCm * thicknessCm) / (6 * lagTimeH);
  const partitionK = (kpCmH * thicknessCm) / diffusivityCm2H;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Diffusivity D (cm²/h)", diffusivityCm2H.toExponential(3)],
      ["Membrane partition K", partitionK.toFixed(3)],
    ],
  };
  return { ok: true, diffusivityCm2H, partitionK, tableData };
}
