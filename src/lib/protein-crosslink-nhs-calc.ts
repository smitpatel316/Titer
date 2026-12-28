// NHS/Maleimide Crosslinking Molar Excess, Dual-Wavelength DOL & Hydrolysis Half-Life (Roadmap D4-116).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MolarExcessResult {
  proteinNmol: number;
  reagentNmol: number;
  reagentUl: number;
  dmsoPct: number;
  dmsoSafe: boolean;
  tableData: TableData;
}

export function computeMolarExcessRxn(input: {
  proteinMg: number;
  proteinMwKda: number;
  rxnVolMl: number;
  molarExcess: number;
  reagentStockMm: number;
}): Result<MolarExcessResult> {
  const { proteinMg, proteinMwKda, rxnVolMl, molarExcess, reagentStockMm } = input ?? {};
  for (const [k, v] of [["proteinMg", proteinMg], ["proteinMwKda", proteinMwKda], ["rxnVolMl", rxnVolMl], ["molarExcess", molarExcess], ["reagentStockMm", reagentStockMm]] as const) {
    if (!Number.isFinite(v) || v <= 0) return { ok: false, error: `${k} must be finite and > 0.` };
  }
  const proteinNmol = (proteinMg / proteinMwKda) * 1000;
  const reagentNmol = proteinNmol * molarExcess;
  const reagentUl = reagentNmol / reagentStockMm; // nmol / (nmol/uL)
  const dmsoPct = (reagentUl / (rxnVolMl * 1000)) * 100;
  const dmsoSafe = dmsoPct <= 10;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Protein (nmol)", proteinNmol.toFixed(2)],
      ["Crosslinker / dye (nmol)", reagentNmol.toFixed(2)],
      ["Stock volume to add (µL)", reagentUl.toFixed(2)],
      ["Final organic solvent / DMSO (%)", `${dmsoPct.toFixed(2)}%`],
      ["DMSO safe (≤ 10%)", dmsoSafe ? "Yes" : "Warning (>10%)"],
    ],
  };
  return { ok: true, proteinNmol, reagentNmol, reagentUl, dmsoPct, dmsoSafe, tableData };
}

export interface DolSpectroResult {
  proteinUm: number;
  dyeUm: number;
  dol: number;
  tableData: TableData;
}

export function computeDolSpectro(input: {
  a280: number;
  aDye: number;
  epsProtein: number;
  epsDye: number;
  correctionFactor280?: number;
  pathlengthCm?: number;
}): Result<DolSpectroResult> {
  const { a280, aDye, epsProtein, epsDye, correctionFactor280 = 0.11, pathlengthCm = 1 } = input ?? {};
  if (!Number.isFinite(a280) || a280 < 0 || !Number.isFinite(aDye) || aDye < 0) return { ok: false, error: "Absorbances must be >= 0." };
  if (!Number.isFinite(epsProtein) || epsProtein <= 0 || !Number.isFinite(epsDye) || epsDye <= 0) return { ok: false, error: "Extinction coefficients must be > 0." };
  if (!Number.isFinite(correctionFactor280) || correctionFactor280 < 0 || correctionFactor280 > 2) return { ok: false, error: "CF_280 must be in [0, 2]." };
  if (!Number.isFinite(pathlengthCm) || pathlengthCm <= 0) return { ok: false, error: "Pathlength must be > 0." };
  const aProtCorr = a280 - aDye * correctionFactor280;
  if (aProtCorr <= 0) return { ok: false, error: "Dye-corrected A280 is <= 0; check CF_280 or absorbances." };
  const proteinUm = (aProtCorr / (epsProtein * pathlengthCm)) * 1e6;
  const dyeUm = (aDye / (epsDye * pathlengthCm)) * 1e6;
  const dol = dyeUm / proteinUm;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Corrected Protein (µM)", proteinUm.toFixed(2)],
      ["Dye (µM)", dyeUm.toFixed(2)],
      ["Degree of Labeling (DOL)", dol.toFixed(3)],
    ],
  };
  return { ok: true, proteinUm, dyeUm, dol, tableData };
}

export interface HydrolysisResult {
  tHalfMin: number;
  remainingAt30MinPct: number;
  remainingAt60MinPct: number;
  tableData: TableData;
}

export function computeHydrolysisHalfLife(input: { ph: number; tempC?: number }): Result<HydrolysisResult> {
  const { ph, tempC = 20 } = input ?? {};
  if (!Number.isFinite(ph) || ph < 5 || ph > 11) return { ok: false, error: "pH must be in [5, 11]." };
  if (!Number.isFinite(tempC) || tempC < 0 || tempC > 50) return { ok: false, error: "tempC must be in [0, 50] °C." };
  // Empirical NHS-ester aqueous hydrolysis (t1/2 ~ 240 min @ pH 7.0, 10 min @ pH 8.6, 20 °C; Q10 ~ 2)
  const baseHalfMin = 240 * Math.pow(10, -0.86 * (ph - 7.0));
  const tHalfMin = baseHalfMin * Math.pow(2, -(tempC - 20) / 10);
  const k = Math.LN2 / tHalfMin;
  const remainingAt30MinPct = Math.exp(-k * 30) * 100;
  const remainingAt60MinPct = Math.exp(-k * 60) * 100;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Estimated NHS t½ (min)", tHalfMin.toFixed(1)],
      ["Intact at 30 min (%)", remainingAt30MinPct.toFixed(1)],
      ["Intact at 60 min (%)", remainingAt60MinPct.toFixed(1)],
    ],
  };
  return { ok: true, tHalfMin, remainingAt30MinPct, remainingAt60MinPct, tableData };
}
