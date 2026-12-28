// Inhalation Aerosol Deposition (MMAD/GSD/FPF), Lung Dose & Kp,uu,lung (Roadmap D4-137).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

export interface MmadGsdFpfResult {
  fpfLt5Pct: number;
  extraFineLt2Pct: number;
  d10Um: number;
  d50Um: number;
  d90Um: number;
  tableData: TableData;
}

export function computeMmadGsdFpf(input: { mmadUm: number; gsd: number }): Result<MmadGsdFpfResult> {
  const { mmadUm, gsd } = input ?? {};
  if (!Number.isFinite(mmadUm) || mmadUm <= 0 || !Number.isFinite(gsd) || gsd <= 1) {
    return { ok: false, error: "Require finite MMAD > 0 and GSD > 1." };
  }
  const lnGsd = Math.log(gsd);
  const fpfLt5Pct = normalCdf(Math.log(5 / mmadUm) / lnGsd) * 100;
  const extraFineLt2Pct = normalCdf(Math.log(2 / mmadUm) / lnGsd) * 100;
  const z90 = 1.2815515655446;
  const d10Um = mmadUm * Math.exp(-z90 * lnGsd);
  const d50Um = mmadUm;
  const d90Um = mmadUm * Math.exp(z90 * lnGsd);
  const tableData: TableData = {
    columns: ["Aerosol Metric", "Value"],
    rows: [
      ["FPF (< 5 µm)", `${fpfLt5Pct.toFixed(1)}%`],
      ["Extra-fine (< 2 µm)", `${extraFineLt2Pct.toFixed(1)}%`],
      ["D10 / D50 / D90 (µm)", `${d10Um.toFixed(2)} / ${d50Um.toFixed(2)} / ${d90Um.toFixed(2)}`],
    ],
  };
  return { ok: true, fpfLt5Pct, extraFineLt2Pct, d10Um, d50Um, d90Um, tableData };
}

export interface DeliveredLungDoseResult {
  fineParticleDoseUg: number;
  lungDoseUgKg: number;
  oropharyngealFractionUg: number;
  tableData: TableData;
}

export function computeDeliveredLungDose(input: {
  emittedDoseUg: number;
  fpfPct: number;
  bodyWeightKg?: number;
}): Result<DeliveredLungDoseResult> {
  const { emittedDoseUg, fpfPct } = input ?? {};
  const bw = input?.bodyWeightKg ?? 70;
  if ([emittedDoseUg, fpfPct, bw].some((v) => !Number.isFinite(v) || v <= 0) || fpfPct > 100) {
    return { ok: false, error: "Require positive emittedDoseUg, bodyWeightKg, and FPF% in (0, 100]." };
  }
  const fineParticleDoseUg = emittedDoseUg * (fpfPct / 100);
  const lungDoseUgKg = fineParticleDoseUg / bw;
  const oropharyngealFractionUg = emittedDoseUg - fineParticleDoseUg;
  const tableData: TableData = {
    columns: ["Dose Partition", "Value"],
    rows: [
      ["Fine particle dose (FPD)", `${fineParticleDoseUg.toFixed(1)} µg`],
      ["Weight-normalized lung dose", `${lungDoseUgKg.toFixed(2)} µg/kg`],
      ["Non-fine fraction (emitted - FPD; incl. oropharyngeal/device/exhaled)", `${oropharyngealFractionUg.toFixed(1)} µg`],
    ],
  };
  return { ok: true, fineParticleDoseUg, lungDoseUgKg, oropharyngealFractionUg, tableData };
}

export interface PulmonaryRatioResult {
  kpTotal: number;
  kpUuLung: number;
  tableData: TableData;
}

export function computePulmonarySystemicRatio(input: {
  aucLung: number;
  aucPlasma: number;
  fuLung: number;
  fuPlasma: number;
}): Result<PulmonaryRatioResult> {
  const { aucLung, aucPlasma, fuLung, fuPlasma } = input ?? {};
  if ([aucLung, aucPlasma, fuLung, fuPlasma].some((v) => !Number.isFinite(v) || v <= 0) || fuLung > 1 || fuPlasma > 1) {
    return { ok: false, error: "Require positive AUCs and fu values in (0, 1]." };
  }
  const kpTotal = aucLung / aucPlasma;
  const kpUuLung = kpTotal * (fuLung / fuPlasma);
  const tableData: TableData = {
    columns: ["Targeting Index", "Value"],
    rows: [
      ["Total Kp,lung (AUC_lung / AUC_plasma)", kpTotal.toFixed(2)],
      ["Unbound Kp,uu,lung", kpUuLung.toFixed(2)],
    ],
  };
  return { ok: true, kpTotal, kpUuLung, tableData };
}
