// Pulmonary inhaled fine-particle dose, lung deposition & absorption split (Roadmap D4-223).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FineParticleResult {
  fineParticleDoseUg: number;
  nonRespirableUg: number;
  tableData: TableData;
}

export function computeFineParticleDose(input: {
  emittedDoseUg: number;
  fpfPct: number;
}): Result<FineParticleResult> {
  const { emittedDoseUg, fpfPct } = input ?? {};
  if (!Number.isFinite(emittedDoseUg) || emittedDoseUg <= 0 || !Number.isFinite(fpfPct) || fpfPct <= 0 || fpfPct > 100) {
    return { ok: false, error: "Require emitted dose > 0 µg and FPF in (0, 100]%." };
  }
  const fineParticleDoseUg = emittedDoseUg * (fpfPct / 100);
  const nonRespirableUg = emittedDoseUg - fineParticleDoseUg;

  const tableData: TableData = {
    columns: ["Fine Particle Dose (FPD)", "Value"],
    rows: [
      ["Emitted Dose", `${emittedDoseUg.toFixed(1)} µg`],
      ["Fine Particle Fraction (FPF)", `${fpfPct.toFixed(1)}%`],
      ["Fine Particle Dose (FPD)", `${fineParticleDoseUg.toFixed(2)} µg`],
      ["Non-Respirable / Impactor Loss", `${nonRespirableUg.toFixed(2)} µg`],
    ],
  };

  return finiteOk({ ok: true, fineParticleDoseUg, nonRespirableUg, tableData });
}

export interface LungDepositResult {
  lungDepositedUg: number;
  oropharyngealUg: number;
  lddPerKgUg: number;
  tableData: TableData;
}

export function computeLungDepositedDose(input: {
  emittedDoseUg: number;
  lungDepositionPct: number;
  bodyWeightKg?: number;
}): Result<LungDepositResult> {
  const emittedDoseUg = input?.emittedDoseUg;
  const lungDepositionPct = input?.lungDepositionPct;
  const bodyWeightKg = input?.bodyWeightKg ?? 70;
  if (!Number.isFinite(emittedDoseUg) || emittedDoseUg <= 0 || !Number.isFinite(lungDepositionPct) ||
      lungDepositionPct < 0 || lungDepositionPct > 100 || !Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0) {
    return { ok: false, error: "Require dose > 0 µg, deposition 0–100%, and weight > 0 kg." };
  }
  const lungDepositedUg = emittedDoseUg * (lungDepositionPct / 100);
  const oropharyngealUg = emittedDoseUg - lungDepositedUg;
  const lddPerKgUg = lungDepositedUg / bodyWeightKg;
  if (!Number.isFinite(lddPerKgUg)) {
    return { ok: false, error: "Lung dose per kg overflowed (dose/weight too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Lung Deposited Dose (LDD)", "Value"],
    rows: [
      ["Lung-Deposited Dose", `${lungDepositedUg.toFixed(2)} µg (${lddPerKgUg.toFixed(3)} µg/kg)`],
      ["Oropharyngeal / Swallowed", `${oropharyngealUg.toFixed(2)} µg`],
    ],
  };

  return finiteOk({ ok: true, lungDepositedUg, oropharyngealUg, lddPerKgUg, tableData });
}

export interface PulmonarySplitResult {
  pulmonaryAbsorbedUg: number;
  oralAbsorbedUg: number;
  totalSystemicUg: number;
  pulmonarySharePct: number;
  tableData: TableData;
}

export function computePulmonaryAbsorptionSplit(input: {
  lungDepositedUg: number;
  swallowedUg: number;
  fLung?: number;
  fOral: number;
}): Result<PulmonarySplitResult> {
  const lungDepositedUg = input?.lungDepositedUg;
  const swallowedUg = input?.swallowedUg;
  const fLung = input?.fLung ?? 0.9;
  const fOral = input?.fOral;
  if (!Number.isFinite(lungDepositedUg) || lungDepositedUg < 0 || !Number.isFinite(swallowedUg) || swallowedUg < 0 ||
      !Number.isFinite(fLung) || fLung < 0 || fLung > 1 || !Number.isFinite(fOral) || fOral < 0 || fOral > 1) {
    return { ok: false, error: "Require non-negative doses and bioavailabilities in [0, 1]." };
  }
  const pulmonaryAbsorbedUg = lungDepositedUg * fLung;
  const oralAbsorbedUg = swallowedUg * fOral;
  const totalSystemicUg = pulmonaryAbsorbedUg + oralAbsorbedUg;
  if (!Number.isFinite(totalSystemicUg)) {
    return { ok: false, error: "Total systemic dose overflowed (doses too large to represent)." };
  }
  if (totalSystemicUg <= 0) {
    return { ok: false, error: "Total systemic absorbed dose must be > 0 µg." };
  }
  const pulmonarySharePct = (pulmonaryAbsorbedUg / totalSystemicUg) * 100;

  const tableData: TableData = {
    columns: ["Pulmonary vs Oral Absorption", "Value"],
    rows: [
      ["Pulmonary Systemic Dose", `${pulmonaryAbsorbedUg.toFixed(2)} µg (F_lung=${fLung})`],
      ["Swallowed Oral Systemic Dose", `${oralAbsorbedUg.toFixed(2)} µg (F_oral=${fOral})`],
      ["Total Systemic Exposure", `${totalSystemicUg.toFixed(2)} µg`],
      ["Pulmonary Contribution (%)", `${pulmonarySharePct.toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, pulmonaryAbsorbedUg, oralAbsorbedUg, totalSystemicUg, pulmonarySharePct, tableData });
}
