// Plasma Protein Binding (RED fu Dilution Correction), Blood:Plasma Rb & Unbound Margin (Roadmap D4-125).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RedFuResult {
  fuDiluted: number;
  fuCorrected: number;
  pctBound: number;
  recoveryPct: number;
  recoveryPass: boolean;
  tableData: TableData;
}

export function computeRedFuDilution(input: {
  cBuffer: number;
  cPlasma: number;
  cInitial: number;
  dilutionFactor?: number;
}): Result<RedFuResult> {
  const { cBuffer, cPlasma, cInitial } = input ?? {};
  const d = input?.dilutionFactor ?? 1;
  if ([cBuffer, cPlasma, cInitial, d].some((v) => !Number.isFinite(v)) || cBuffer < 0 || cPlasma <= 0 || cInitial <= 0 || d < 1) {
    return { ok: false, error: "Require finite cBuffer >= 0, cPlasma > 0, cInitial > 0, dilutionFactor >= 1." };
  }
  const fuRaw = cBuffer / cPlasma;
  const fuDiluted = Math.min(1, fuRaw);
  const fuCorrected = fuDiluted <= 0 ? 0 : 1 / (d * (1 / fuDiluted - 1) + 1);
  const pctBound = (1 - fuCorrected) * 100;
  const recoveryPct = ((cBuffer + cPlasma) / cInitial) * 100;
  const recoveryPass = recoveryPct >= 70 && recoveryPct <= 130;

  const tableData: TableData = {
    columns: ["Parameter", "Value", "Status"],
    rows: [
      ["Diluted f_u,d", fuDiluted.toFixed(4), `D=${d}`],
      ["Kalvass-Maurer f_u", fuCorrected.toFixed(4), `${pctBound.toFixed(1)}% bound`],
      ["Mass-balance recovery", `${recoveryPct.toFixed(1)}%`, recoveryPass ? "PASS (70-130%)" : "WARN"],
      ...(fuRaw > 1 ? [["QC", "WARN: buffer conc > plasma conc (f_u capped at 1)", ""]] : []),
    ],
  };
  return { ok: true, fuDiluted, fuCorrected, pctBound, recoveryPct, recoveryPass, tableData };
}

export interface BloodPlasmaRbResult {
  rbRatio: number;
  kpRbc: number;
  pctInRbc: number;
  tableData: TableData;
}

export function computeBloodPlasmaRb(input: {
  cBlood: number;
  cPlasma: number;
  hematocrit: number;
}): Result<BloodPlasmaRbResult> {
  const { cBlood, cPlasma, hematocrit } = input ?? {};
  if ([cBlood, cPlasma, hematocrit].some((v) => !Number.isFinite(v)) || cBlood < 0 || cPlasma <= 0 || hematocrit <= 0.05 || hematocrit >= 0.85) {
    return { ok: false, error: "Require cBlood >= 0, cPlasma > 0, and Hct in (0.05, 0.85)." };
  }
  const rbRatio = cBlood / cPlasma;
  const kpRbc = (rbRatio - (1 - hematocrit)) / hematocrit;
  const pctInRbc = rbRatio > 0 ? Math.max(0, Math.min(100, ((kpRbc * hematocrit) / rbRatio) * 100)) : 0;

  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Blood:Plasma ratio (R_b)", rbRatio.toFixed(3)],
      ["RBC partition (K_p,rbc)", kpRbc.toFixed(3)],
      ["% drug in RBCs", `${pctInRbc.toFixed(1)}%`],
      ...(kpRbc < 0 ? [["QC", "WARN: R_b below plasma fraction — K_p,rbc negative, check inputs"]] : []),
    ],
  };
  return { ok: true, rbRatio, kpRbc, pctInRbc, tableData };
}

export interface UnboundMarginResult {
  cUnbound: number;
  foldOverIc50: number;
  occupancyPct: number;
  tableData: TableData;
}

export function computeUnboundTargetMargin(input: {
  cTotal: number;
  fu: number;
  ic50: number;
}): Result<UnboundMarginResult> {
  const { cTotal, fu, ic50 } = input ?? {};
  if ([cTotal, fu, ic50].some((v) => !Number.isFinite(v)) || cTotal < 0 || fu <= 0 || fu > 1 || ic50 <= 0) {
    return { ok: false, error: "Require cTotal >= 0, fu in (0, 1], and ic50 > 0." };
  }
  const cUnbound = cTotal * fu;
  const foldOverIc50 = cUnbound / ic50;
  const occupancyPct = (cUnbound / (cUnbound + ic50)) * 100;
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Unbound C_u", cUnbound.toFixed(3)],
      ["C_u / IC50 margin", `${foldOverIc50.toFixed(2)}×`],
      ["Target occupancy", `${occupancyPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, cUnbound, foldOverIc50, occupancyPct, tableData };
}
