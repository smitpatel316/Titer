// ISH / FISH probe dilution, formamide stringency Tm & SNR (Roadmap D4-262).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface IshDilutionResult {
  probeVolUl: number;
  bufferVolUl: number;
  tableData: TableData;
}

export function computeIshProbeDilution(input: {
  stockNm: number;
  targetNm: number;
  finalVolUl: number;
}): Result<IshDilutionResult> {
  const { stockNm, targetNm, finalVolUl } = input ?? {};
  if (
    !Number.isFinite(stockNm) || stockNm <= 0 ||
    !Number.isFinite(targetNm) || targetNm <= 0 ||
    !Number.isFinite(finalVolUl) || finalVolUl <= 0 ||
    targetNm > stockNm
  ) {
    return { ok: false, error: "Require positive values and target concentration <= stock." };
  }
  const probeVolUl = (targetNm / stockNm) * finalVolUl;
  const bufferVolUl = finalVolUl - probeVolUl;
  const tableData: TableData = {
    columns: ["ISH / FISH Probe Mix", "Value"],
    rows: [
      ["Probe Stock Volume", `${probeVolUl.toPrecision(4)} µL`],
      ["Hybridization Buffer", `${bufferVolUl.toPrecision(4)} µL`],
    ],
  };
  return finiteOk({ ok: true, probeVolUl, bufferVolUl, tableData });
}

export interface IshTmResult {
  effectiveTmC: number;
  washTmC: number;
  tableData: TableData;
}

export function computeIshFormamideTm(input: {
  baseTmC: number;
  formamidePct: number;
}): Result<IshTmResult> {
  const { baseTmC, formamidePct } = input ?? {};
  if (!Number.isFinite(baseTmC) || !Number.isFinite(formamidePct) || formamidePct < 0 || formamidePct > 100) {
    return { ok: false, error: "Require finite base Tm and formamide % in [0, 100]." };
  }
  const effectiveTmC = baseTmC - 0.65 * formamidePct;
  // Stringency wash runs below the effective Tm; washing above it
  // dissociates the probe the wash is meant to retain.
  const washTmC = effectiveTmC - 5;
  const tableData: TableData = {
    columns: ["ISH Stringency Tm (Formamide)", "Value"],
    rows: [
      ["Effective Tm (-0.65 °C/% formamide)", `${effectiveTmC.toFixed(1)} °C`],
      ["Suggested Stringency Wash (Tm - 5 °C)", `${washTmC.toFixed(1)} °C`],
    ],
  };
  return finiteOk({ ok: true, effectiveTmC, washTmC, tableData });
}

export interface IshSnrResult {
  sbr: number;
  snr: number;
  tableData: TableData;
}

export function computeIshSnr(input: {
  signalIntensity: number;
  backgroundMean: number;
  backgroundSd: number;
}): Result<IshSnrResult> {
  const { signalIntensity, backgroundMean, backgroundSd } = input ?? {};
  if (
    !Number.isFinite(signalIntensity) || signalIntensity < 0 ||
    !Number.isFinite(backgroundMean) || !Number.isFinite(backgroundSd) ||
    backgroundMean <= 0 || backgroundSd <= 0
  ) {
    return { ok: false, error: "Require signal >= 0 with background mean and SD > 0." };
  }
  const sbr = signalIntensity / backgroundMean;
  const snr = (signalIntensity - backgroundMean) / backgroundSd;
  const tableData: TableData = {
    columns: ["ISH / FISH Signal Quality", "Value"],
    rows: [
      ["Signal-to-Background Ratio (SBR)", sbr.toFixed(2)],
      ["Signal-to-Noise Ratio (SNR)", snr.toFixed(2)],
    ],
  };
  return finiteOk({ ok: true, sbr, snr, tableData });
}
