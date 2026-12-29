// Henderson-Hasselbalch pH Solubility, BCS Dose Number & Salt Screen pHmax (Roadmap D4-149).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface HhSolubilityResult {
  solubilityMgMl: number;
  foldOverIntrinsic: number;
  tableData: TableData;
}

export function computeHhPhSolubility(input: {
  s0MgMl: number;
  pKa: number;
  pH: number;
  ionType?: "acid" | "base";
}): Result<HhSolubilityResult> {
  const { s0MgMl, pKa, pH } = input ?? {};
  const ionType = input?.ionType ?? "base";
  if (ionType !== "acid" && ionType !== "base") {
    return { ok: false, error: 'ionType must be "acid" or "base".' };
  }
  if ([s0MgMl, pKa, pH].some((v) => !Number.isFinite(v)) || s0MgMl <= 0 || pH < 0 || pH > 14 || pKa < 0 || pKa > 14) {
    return { ok: false, error: "Require S0 > 0 and pH, pKa in [0, 14]." };
  }
  const exp = ionType === "acid" ? pH - pKa : pKa - pH;
  // No silent clamp: pH/pKa in [0,14] keeps 10^exp within double range,
  // and clamping at 1e10 understated fold-solubility by up to 1e4x.
  const foldOverIntrinsic = 1 + Math.pow(10, exp);
  const solubilityMgMl = s0MgMl * foldOverIntrinsic;
  if (!Number.isFinite(solubilityMgMl)) {
    return { ok: false, error: "Apparent solubility overflowed the finite range; check S0 magnitude." };
  }
  const tableData: TableData = {
    columns: ["Henderson–Hasselbalch Solubility", "Value"],
    rows: [
      ["Compound class / pH", `${ionType} at pH ${pH.toFixed(1)}`],
      ["Fold vs intrinsic S₀", `${foldOverIntrinsic.toFixed(2)}×`],
      ["Apparent solubility", `${solubilityMgMl.toFixed(3)} mg/mL`],
    ],
  };
  return { ok: true, solubilityMgMl, foldOverIntrinsic, tableData };
}

export interface PkaBcsDoseResult {
  doseNumber: number;
  highSolubility: boolean;
  tableData: TableData;
}

export function computePkaBcsDoseNumber(input: {
  maxDoseMg: number;
  minSolubilityMgMl: number;
  volumeMl?: number;
}): Result<PkaBcsDoseResult> {
  const { maxDoseMg, minSolubilityMgMl } = input ?? {};
  const vol = input?.volumeMl ?? 250;
  if ([maxDoseMg, minSolubilityMgMl, vol].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Dose, solubility, and volume must be positive." };
  }
  const doseNumber = maxDoseMg / (minSolubilityMgMl * vol);
  const highSolubility = doseNumber <= 1;
  const tableData: TableData = {
    columns: ["BCS Dose Number (D₀)", "Value"],
    rows: [
      ["D₀ = M₀ / (V₀ · C_s)", doseNumber.toFixed(3)],
      ["BCS Solubility Class", highSolubility ? "HIGH (D₀ <= 1)" : "LOW (D₀ > 1)"],
    ],
  };
  return { ok: true, doseNumber, highSolubility, tableData };
}

export interface SaltPhMaxResult {
  pHMax: number;
  tableData: TableData;
}

export function computeSaltScreenPhmax(input: {
  pKa: number;
  s0MgMl: number;
  kspSaltMgMl: number;
  ionType?: "base" | "acid";
}): Result<SaltPhMaxResult> {
  const { pKa, s0MgMl, kspSaltMgMl } = input ?? {};
  const ionType = input?.ionType ?? "base";
  if (ionType !== "acid" && ionType !== "base") {
    return { ok: false, error: 'ionType must be "acid" or "base".' };
  }
  if ([pKa, s0MgMl, kspSaltMgMl].some((v) => !Number.isFinite(v)) || s0MgMl <= 0 || kspSaltMgMl <= 0 || pKa < 0 || pKa > 14) {
    return { ok: false, error: "Require S0, salt solubility > 0 and pKa in [0, 14]." };
  }
  const ratio = Math.log10(kspSaltMgMl / s0MgMl);
  const pHMax = ionType === "base" ? pKa + Math.log10(s0MgMl / kspSaltMgMl) : pKa + ratio;
  const tableData: TableData = {
    columns: ["Salt Screening pH_max", "Value"],
    rows: [
      ["Class / pKa", `${ionType} (pKa ${pKa.toFixed(2)})`],
      ["pH_max transition", pHMax.toFixed(2)],
    ],
  };
  return { ok: true, pHMax, tableData };
}