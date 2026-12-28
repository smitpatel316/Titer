// Furchgott Irreversible Inactivation Receptor K_A, Receptor Reserve & Partial Agonist K_p (Roadmap D4-119).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FurchgottKaResult {
  kaM: number;
  pKa: number;
  fractionRemainingQ: number;
  tableData: TableData;
}

export function computeFurchgottKa(input: {
  slope: number;
  intercept: number;
}): Result<FurchgottKaResult> {
  const { slope, intercept } = input ?? {};
  // Furchgott double-reciprocal plot: 1/[A] = (slope)*1/[A'] + intercept => q = 1/slope, K_A = (slope - 1)/intercept
  if (!Number.isFinite(slope) || !Number.isFinite(intercept) || slope <= 1 || intercept <= 0) {
    return { ok: false, error: "Furchgott plot requires slope > 1 and intercept > 0." };
  }
  const fractionRemainingQ = 1 / slope;
  const kaM = (slope - 1) / intercept;
  const pKa = -Math.log10(kaM);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Remaining receptor fraction (q)", fractionRemainingQ.toFixed(4)],
      ["Agonist K_A (nM)", (kaM * 1e9).toExponential(3)],
      ["pK_A", pKa.toFixed(3)],
    ],
  };
  return { ok: true, kaM, pKa, fractionRemainingQ, tableData };
}

export interface ReceptorReserveResult {
  occupancyAtEc50Pct: number;
  receptorReservePct: number;
  kaOverEc50: number;
  tableData: TableData;
}

export function computeReceptorReservePct(input: { kaM: number; ec50M: number }): Result<ReceptorReserveResult> {
  const { kaM, ec50M } = input ?? {};
  if (!Number.isFinite(kaM) || kaM <= 0 || !Number.isFinite(ec50M) || ec50M <= 0) {
    return { ok: false, error: "K_A and EC50 must be finite and > 0 M." };
  }
  const occupancyAtEc50Pct = (ec50M / (kaM + ec50M)) * 100;
  const receptorReservePct = Math.max(0, 100 - occupancyAtEc50Pct);
  const kaOverEc50 = kaM / ec50M;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Occupancy at EC₅₀ (%)", occupancyAtEc50Pct.toFixed(2)],
      ["Spare receptors / reserve (%)", receptorReservePct.toFixed(2)],
      ["K_A / EC₅₀ ratio", kaOverEc50.toFixed(2)],
    ],
  };
  return { ok: true, occupancyAtEc50Pct, receptorReservePct, kaOverEc50, tableData };
}

export interface PartialAgonistKpResult {
  kpM: number;
  pKp: number;
  tableData: TableData;
}

export function computePartialAgonistKp(input: { slope: number; intercept: number }): Result<PartialAgonistKpResult> {
  const { slope, intercept } = input ?? {};
  // Barlow-Scott-Stephenson: 1/[A] = slope*(1/[P]) + intercept => K_p = slope / intercept
  if (!Number.isFinite(slope) || !Number.isFinite(intercept) || slope <= 0 || intercept <= 0) {
    return { ok: false, error: "Barlow-Scott-Stephenson plot requires slope > 0 and intercept > 0." };
  }
  const kpM = slope / intercept;
  const pKp = -Math.log10(kpM);
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Partial agonist K_p (nM)", (kpM * 1e9).toExponential(3)],
      ["pK_p", pKp.toFixed(3)],
    ],
  };
  return { ok: true, kpM, pKp, tableData };
}
