// NHS-Ester Biotinylation, HABA/Avidin DOL & Fluorescent Dye DOL (Roadmap D4-146).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface NhsExcessResult {
  proteinNmol: number;
  reagentUl: number;
  tableData: TableData;
}

export function computeNhsReagentExcess(input: {
  proteinMg: number;
  proteinMwKda: number;
  molarExcess?: number;
  reagentStockMm?: number;
}): Result<NhsExcessResult> {
  const { proteinMg, proteinMwKda } = input ?? {};
  const excess = input?.molarExcess ?? 20;
  const stockMm = input?.reagentStockMm ?? 10;
  if ([proteinMg, proteinMwKda, excess, stockMm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All NHS labeling inputs must be positive." };
  }
  const proteinNmol = (proteinMg / proteinMwKda) * 1000;
  const reagentNmol = proteinNmol * excess;
  const reagentUl = reagentNmol / stockMm;
  const tableData: TableData = {
    columns: ["NHS-Ester Setup", "Value"],
    rows: [
      ["Protein amount", `${proteinNmol.toFixed(2)} nmol`],
      [`Reagent (${excess}× molar excess)`, `${reagentNmol.toFixed(1)} nmol`],
      [`Stock volume (${stockMm} mM)`, `${reagentUl.toFixed(2)} µL`],
    ],
  };
  return { ok: true, proteinNmol, reagentUl, tableData };
}

export interface HabaBiotinResult {
  biotinMm: number;
  dol: number;
  tableData: TableData;
}

export function computeHabaBiotinDol(input: {
  a500Before: number;
  a500After: number;
  proteinConcMgMl: number;
  proteinMwKda: number;
  dilutionFactor?: number;
}): Result<HabaBiotinResult> {
  const { a500Before, a500After, proteinConcMgMl, proteinMwKda } = input ?? {};
  const df = input?.dilutionFactor ?? 1;
  if ([a500Before, a500After, proteinConcMgMl, proteinMwKda, df].some((v) => !Number.isFinite(v)) ||
      a500Before <= a500After || a500After < 0 || proteinConcMgMl <= 0 || proteinMwKda <= 0 || df < 1) {
    return { ok: false, error: "Require A500_before > A500_after >= 0, positive protein conc/MW, and dilution >= 1." };
  }
  const deltaA = a500Before - a500After;
  // HABA-avidin extinction at 500 nm = 34,000 M^-1 cm^-1
  const biotinMm = (deltaA / 34) * df;
  const proteinMm = proteinConcMgMl / proteinMwKda;
  const dol = biotinMm / proteinMm;
  const tableData: TableData = {
    columns: ["HABA/Avidin Biotin DOL", "Value"],
    rows: [
      ["ΔA500", deltaA.toFixed(3)],
      ["Biotin concentration", `${biotinMm.toFixed(4)} mM`],
      ["Degree of Labeling (mol/mol)", dol.toFixed(2)],
    ],
  };
  return { ok: true, biotinMm, dol, tableData };
}

export interface DyeDolResult {
  proteinM: number;
  dyeM: number;
  dol: number;
  tableData: TableData;
}

export function computeDyeDolA280(input: {
  a280: number;
  aMax: number;
  epsProtein: number;
  epsDye: number;
  correctionFactor: number;
}): Result<DyeDolResult> {
  const { a280, aMax, epsProtein, epsDye, correctionFactor } = input ?? {};
  if ([a280, aMax, epsProtein, epsDye, correctionFactor].some((v) => !Number.isFinite(v)) ||
      a280 <= 0 || aMax < 0 || epsProtein <= 0 || epsDye <= 0 || correctionFactor < 0 || correctionFactor >= 1) {
    return { ok: false, error: "Require positive A280/extinctions, Amax >= 0, and CF in [0, 1)." };
  }
  const netA280 = a280 - aMax * correctionFactor;
  if (netA280 <= 0) return { ok: false, error: "Dye-corrected A280 is <= 0." };
  const proteinM = netA280 / epsProtein;
  const dyeM = aMax / epsDye;
  const dol = dyeM / proteinM;
  const tableData: TableData = {
    columns: ["Dye DOL (A280/Amax)", "Value"],
    rows: [
      ["Corrected A280", netA280.toFixed(3)],
      ["Dye / Protein DOL", `${dol.toFixed(2)} mol/mol`],
    ],
  };
  return { ok: true, proteinM, dyeM, dol, tableData };
}