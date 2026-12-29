// Inhaled dry-powder blending: carrier/fines ratio, emitted & fine
// particle dose, and USP <905> content-uniformity acceptance value
// (Roadmap D4-157).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BlendRatioResult {
  drugPct: number;
  carrierMg: number;
  finesMg: number;
  tableData: TableData;
}

export function computeDpiBlendRatio(input: {
  doseMg: number;
  drugPct: number;
  finesPctOfCarrier?: number;
}): Result<BlendRatioResult> {
  const { doseMg, drugPct } = input ?? ({} as never);
  const finesPctOfCarrier = input?.finesPctOfCarrier ?? 10;
  if ([doseMg, drugPct].some((v) => !Number.isFinite(v) || v <= 0) || drugPct >= 100
      || !Number.isFinite(finesPctOfCarrier) || finesPctOfCarrier < 0 || finesPctOfCarrier >= 100) {
    return { ok: false, error: "Dose must be positive, drug % in (0, 100), fines % in [0, 100)." };
  }
  const carrierTotalMg = doseMg * (1 - drugPct / 100);
  const finesMg = carrierTotalMg * (finesPctOfCarrier / 100);
  const carrierMg = carrierTotalMg - finesMg;
  const tableData: TableData = {
    columns: ["DPI blend per dose", "Value"],
    rows: [
      ["Drug", `${((doseMg * drugPct) / 100).toFixed(3)} mg (${drugPct}%)`],
      ["Coarse carrier", `${carrierMg.toFixed(3)} mg`],
      ["Fine lactose", `${finesMg.toFixed(3)} mg`],
    ],
  };
  if (![carrierMg, finesMg].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, drugPct, carrierMg, finesMg, tableData };
}

export interface EmittedDoseResult {
  emittedMg: number;
  fineParticleMg: number;
  tableData: TableData;
}

export function computeDpiEmittedFineDose(input: {
  nominalMg: number;
  emittedPct: number;
  fineParticleFractionPct: number;
}): Result<EmittedDoseResult> {
  const { nominalMg, emittedPct, fineParticleFractionPct } = input ?? ({} as never);
  if (!Number.isFinite(nominalMg) || nominalMg <= 0
      || [emittedPct, fineParticleFractionPct].some((v) => !Number.isFinite(v) || v <= 0 || v > 100)) {
    return { ok: false, error: "Nominal dose must be positive; emitted/FPF % in (0, 100]." };
  }
  const emittedMg = nominalMg * (emittedPct / 100);
  const fineParticleMg = emittedMg * (fineParticleFractionPct / 100);
  const tableData: TableData = {
    columns: ["DPI emitted / fine particle dose", "Value"],
    rows: [
      ["Emitted dose", `${emittedMg.toFixed(3)} mg`],
      ["Fine particle dose (< 5 um)", `${fineParticleMg.toFixed(3)} mg`],
    ],
  };
  if (![emittedMg, fineParticleMg].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, emittedMg, fineParticleMg, tableData };
}

export interface AcceptanceValueResult {
  acceptanceValue: number;
  meanPct: number;
  sdPct: number;
  passesStage1: boolean;
  tableData: TableData;
}

export function computeUsp905AcceptanceValue(input: { unitsPctLabel: number[] }): Result<AcceptanceValueResult> {
  const units = input?.unitsPctLabel;
  if (!Array.isArray(units) || (units.length !== 10 && units.length !== 30)) {
    return { ok: false, error: "USP <905> needs 10 (stage 1) or 30 (stage 2) unit contents (% label claim)." };
  }
  if (units.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Unit contents must be positive (% label claim)." };
  }
  const n = units.length;
  const meanPct = units.reduce((s, v) => s + v, 0) / n;
  const sdPct = Math.sqrt(units.reduce((s, v) => s + (v - meanPct) ** 2, 0) / (n - 1));
  const k = n === 10 ? 2.4 : 2.0;
  // Reference value M: mean if 98.5-101.5, else the nearer bound.
  const m = meanPct < 98.5 ? 98.5 : meanPct > 101.5 ? 101.5 : meanPct;
  const acceptanceValue = Math.abs(m - meanPct) + k * sdPct;
  // Stage 2 (30 units) additionally requires every unit within
  // 75-125% of M (sweep 186).
  const unitsInRange = units.every((v) => v >= 0.75 * m && v <= 1.25 * m);
  const passesStage1 = acceptanceValue <= 15 && (n === 10 || unitsInRange);
  const tableData: TableData = {
    columns: ["USP <905> content uniformity", "Value"],
    rows: [
      ["Units / mean / SD (% label)", `${n} / ${meanPct.toFixed(2)} / ${sdPct.toFixed(2)}`],
      ["Acceptance value", acceptanceValue.toFixed(2)],
      ["Verdict (AV <= 15" + (n === 30 ? ", units 75-125% of M" : "") + ")", passesStage1 ? "Pass" : n === 10 ? "Fail / proceed to stage 2" : "Fail"],
    ],
  };
  if (![acceptanceValue, meanPct, sdPct].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." }; // sweep186 lane D
  return { ok: true, acceptanceValue, meanPct, sdPct, passesStage1, tableData };
}
