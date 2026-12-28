// Hepatic Well-Stirred Clearance, Oral Bioavailability/DDI & Renal Secretion Ratio (Roadmap D4-105).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface HepaticClearanceResult {
  fuBlood: number;
  clH: number;
  eh: number;
  fh: number;
  classification: "Low (<0.3)" | "Intermediate (0.3-0.7)" | "High (>0.7)";
  tableData: TableData;
}

export function computeHepaticWellStirred(input: {
  qhMlMin?: number;
  fuPlasma: number;
  clIntMlMin: number;
  rbToP?: number;
}): Result<HepaticClearanceResult> {
  const { qhMlMin = 1450, fuPlasma, clIntMlMin, rbToP = 1 } = input ?? {};
  if (!Number.isFinite(qhMlMin) || qhMlMin <= 0) return { ok: false, error: "Hepatic blood flow Q_H must be > 0 mL/min." };
  if (!Number.isFinite(fuPlasma) || fuPlasma <= 0 || fuPlasma > 1) return { ok: false, error: "fu_plasma must be in (0, 1]." };
  if (!Number.isFinite(clIntMlMin) || clIntMlMin <= 0) return { ok: false, error: "CL_int must be > 0 mL/min." };
  if (!Number.isFinite(rbToP) || rbToP <= 0) return { ok: false, error: "Blood-to-plasma ratio Rb:p must be > 0." };

  const fuBlood = fuPlasma / rbToP;
  const clH = (qhMlMin * fuBlood * clIntMlMin) / (qhMlMin + fuBlood * clIntMlMin);
  const eh = clH / qhMlMin;
  const fh = 1 - eh;
  const classification = eh < 0.3 ? "Low (<0.3)" : eh <= 0.7 ? "Intermediate (0.3-0.7)" : "High (>0.7)";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["fu_blood", fuBlood.toFixed(4)],
      ["CL_H (mL/min)", clH.toFixed(2)],
      ["Extraction ratio (E_H)", eh.toFixed(4)],
      ["Hepatic availability (F_H)", fh.toFixed(4)],
      ["Classification", classification],
    ],
  };
  return { ok: true, fuBlood, clH, eh, fh, classification, tableData };
}

export interface OralBioavailabilityResult {
  fTotal: number;
  clOverF: number;
  aucOralMgHPerL: number;
  aucr: number;
  tableData: TableData;
}

export function computeOralBioavailability(input: {
  fa: number;
  fg: number;
  fh: number;
  doseMg: number;
  clSysLPerH: number;
  fmCyp?: number;
  inhibitionFold?: number;
}): Result<OralBioavailabilityResult> {
  const { fa, fg, fh, doseMg, clSysLPerH, fmCyp = 0.8, inhibitionFold = 1 } = input ?? {};
  for (const [k, v] of [["fa", fa], ["fg", fg], ["fh", fh]] as const) {
    if (!Number.isFinite(v) || v <= 0 || v > 1) return { ok: false, error: `${k} must be in (0, 1].` };
  }
  if (!Number.isFinite(doseMg) || doseMg <= 0) return { ok: false, error: "doseMg must be > 0." };
  if (!Number.isFinite(clSysLPerH) || clSysLPerH <= 0) return { ok: false, error: "clSysLPerH must be > 0." };
  if (!Number.isFinite(fmCyp) || fmCyp < 0 || fmCyp > 1) return { ok: false, error: "fmCyp must be in [0, 1]." };
  if (!Number.isFinite(inhibitionFold) || inhibitionFold < 1) return { ok: false, error: "inhibitionFold must be >= 1." };

  const fTotal = fa * fg * fh;
  const clOverF = clSysLPerH / fTotal;
  const aucOralMgHPerL = (doseMg * fTotal) / clSysLPerH;
  const aucr = 1 / (fmCyp / inhibitionFold + (1 - fmCyp));
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Oral F (%)", (fTotal * 100).toFixed(2)],
      ["CL/F (L/h)", clOverF.toFixed(2)],
      ["AUC_oral (mg·h/L)", aucOralMgHPerL.toFixed(3)],
      ["DDI AUCR (fold)", aucr.toFixed(3)],
    ],
  };
  return { ok: true, fTotal, clOverF, aucOralMgHPerL, aucr, tableData };
}

export interface RenalSecretionResult {
  clFiltrationMlMin: number;
  clearanceRatio: number;
  netSecretionMlMin: number;
  reabsorptionPct: number;
  mechanism: "Net active secretion" | "Passive filtration" | "Net tubular reabsorption";
  tableData: TableData;
}

export function computeRenalSecretion(input: {
  clRenalMlMin: number;
  fuPlasma: number;
  gfrMlMin?: number;
}): Result<RenalSecretionResult> {
  const { clRenalMlMin, fuPlasma, gfrMlMin = 120 } = input ?? {};
  if (!Number.isFinite(clRenalMlMin) || clRenalMlMin < 0) return { ok: false, error: "CL_renal must be >= 0 mL/min." };
  if (!Number.isFinite(fuPlasma) || fuPlasma <= 0 || fuPlasma > 1) return { ok: false, error: "fu_plasma must be in (0, 1]." };
  if (!Number.isFinite(gfrMlMin) || gfrMlMin <= 0) return { ok: false, error: "GFR must be > 0 mL/min." };

  const clFiltrationMlMin = fuPlasma * gfrMlMin;
  const clearanceRatio = clRenalMlMin / clFiltrationMlMin;
  const netSecretionMlMin = clRenalMlMin - clFiltrationMlMin;
  const reabsorptionPct = clRenalMlMin < clFiltrationMlMin ? (1 - clearanceRatio) * 100 : 0;
  const mechanism = clearanceRatio > 1.05
    ? "Net active secretion"
    : clearanceRatio < 0.95
      ? "Net tubular reabsorption"
      : "Passive filtration";
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["CL_filtration (fu·GFR, mL/min)", clFiltrationMlMin.toFixed(2)],
      ["Clearance ratio (CL_R / fu·GFR)", clearanceRatio.toFixed(3)],
      ["Net secretion (mL/min)", netSecretionMlMin.toFixed(2)],
      ["Reabsorption (%)", reabsorptionPct.toFixed(1)],
      ["Mechanism", mechanism],
    ],
  };
  return { ok: true, clFiltrationMlMin, clearanceRatio, netSecretionMlMin, reabsorptionPct, mechanism, tableData };
}
