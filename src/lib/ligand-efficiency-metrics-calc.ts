// Medicinal Chemistry Ligand Efficiency Metrics (LE, BEI, SEI, LLE, LELP, FQ) (Roadmap D4-209).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LeBeSeiResult {
  le: number;
  bei: number;
  sei: number;
  tableData: TableData;
}

export function computeLeBeSeiMetrics(input: {
  pIc50: number;
  heavyAtoms: number;
  mwDa: number;
  tpsaA2: number;
}): Result<LeBeSeiResult> {
  const { pIc50, heavyAtoms, mwDa, tpsaA2 } = input ?? {};
  if ([pIc50, heavyAtoms, mwDa, tpsaA2].some((v) => !Number.isFinite(v) || v <= 0) || !Number.isInteger(heavyAtoms)) {
    return { ok: false, error: "pIC50, heavy atoms, MW, and TPSA must all be positive." };
  }
  const le = (1.37 * pIc50) / heavyAtoms;
  const bei = pIc50 / (mwDa / 1000);
  const sei = pIc50 / (tpsaA2 / 100);
  if (![le, bei, sei].every(Number.isFinite)) return { ok: false, error: "Efficiency metrics overflowed to a non-finite value; rescale the inputs." };
  const tableData: TableData = {
    columns: ["Efficiency Metric", "Value"],
    rows: [
      ["LE (kcal/mol/HA)", le.toFixed(3)],
      ["BEI (pIC50 / kDa)", bei.toFixed(2)],
      ["SEI (pIC50 / (TPSA/100))", sei.toFixed(2)],
    ],
  };
  return finiteOk({ ok: true, le, bei, sei, tableData });
}

export interface LleLelpResult {
  lle: number;
  lelp: number;
  tableData: TableData;
}

export function computeLleLipeLelp(input: {
  pIc50: number;
  clogP: number;
  heavyAtoms: number;
}): Result<LleLelpResult> {
  const { pIc50, clogP, heavyAtoms } = input ?? {};
  if (!Number.isFinite(pIc50) || !Number.isFinite(clogP) || !Number.isFinite(heavyAtoms) || pIc50 <= 0 || heavyAtoms <= 0 || !Number.isInteger(heavyAtoms)) {
    return { ok: false, error: "Require pIC50 > 0, heavy atoms > 0, and finite cLogP." };
  }
  const le = (1.37 * pIc50) / heavyAtoms;
  const lle = pIc50 - clogP;
  const lelp = clogP / le;
  const tableData: TableData = {
    columns: ["Lipophilic Efficiency", "Value"],
    rows: [
      ["LLE / LipE (pIC50 − cLogP)", lle.toFixed(2)],
      ["LELP (cLogP / LE)", lelp.toFixed(2)],
    ],
  };
  return finiteOk({ ok: true, lle, lelp, tableData });
}

export interface FitQualityResult {
  le: number;
  leScale: number;
  fq: number;
  tableData: TableData;
}

export function computeFitQualityFq(input: {
  pIc50: number;
  heavyAtoms: number;
}): Result<FitQualityResult> {
  const { pIc50, heavyAtoms } = input ?? {};
  if (!Number.isFinite(pIc50) || !Number.isFinite(heavyAtoms) || pIc50 <= 0 || heavyAtoms < 1 || !Number.isInteger(heavyAtoms)) {
    return { ok: false, error: "Require pIC50 > 0 and heavy atoms >= 1." };
  }
  const le = (1.37 * pIc50) / heavyAtoms;
  // Reynolds et al. (2008) LE_scale = 0.0715 + 7.5328/HA + 25.7079/HA^2 - 361.4722/HA^3
  const ha = Math.max(10, heavyAtoms);
  const leScale = 0.0715 + 7.5328 / ha + 25.7079 / (ha * ha) - 361.4722 / (ha * ha * ha);
  const fq = le / leScale;
  const tableData: TableData = {
    columns: ["Fit Quality (Reynolds)", "Value"],
    rows: [
      ["LE", le.toFixed(3)],
      ["LE_scale", leScale.toFixed(3)],
      ["FQ (LE / LE_scale)", fq.toFixed(2)],
      ...(heavyAtoms < 10 ? [["Warning", `HA=${heavyAtoms} < 10: LE_scale evaluated at HA=10 (Reynolds fit floor); FQ is approximate`]] : []),
    ],
  };
  return finiteOk({ ok: true, le, leScale, fq, tableData });
}
