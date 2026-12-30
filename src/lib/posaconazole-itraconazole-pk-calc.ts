// Posaconazole & itraconazole antifungal TDM calculator (Roadmap D4-273).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PosaconazoleTroughResult {
  targetMinMgL: number;
  marginMgL: number;
  status: "Subtherapeutic" | "Therapeutic" | "Supratherapeutic (Watch)";
  tableData: TableData;
}

export function computePosaconazoleTrough(input: {
  cminMgL: number;
  indication?: "prophylaxis" | "treatment";
}): Result<PosaconazoleTroughResult> {
  const cmin = input?.cminMgL;
  const indication = input?.indication ?? "prophylaxis";
  if (!Number.isFinite(cmin) || cmin < 0) {
    return { ok: false, error: "Posaconazole trough must be a finite value >= 0 mg/L." };
  }
  if (indication !== "prophylaxis" && indication !== "treatment") {
    return { ok: false, error: "Indication must be 'prophylaxis' or 'treatment'." };
  }
  const targetMinMgL = indication === "treatment" ? 1.0 : 0.7;
  const marginMgL = cmin - targetMinMgL;
  const status: PosaconazoleTroughResult["status"] =
    cmin < targetMinMgL ? "Subtherapeutic" : cmin > 3.75 ? "Supratherapeutic (Watch)" : "Therapeutic";

  const tableData: TableData = {
    columns: ["Posaconazole TDM Metric", "Value"],
    rows: [
      ["Measured Trough (Cmin)", `${cmin.toFixed(2)} mg/L`],
      ["Target Minimum", `${targetMinMgL.toFixed(2)} mg/L (${indication})`],
      ["Margin / Status", `${marginMgL >= 0 ? "+" : ""}${marginMgL.toFixed(2)} mg/L · ${status}`],
    ],
  };
  return finiteOk({ ok: true, targetMinMgL, marginMgL, status, tableData });
}

export interface PosaconazoleDoseAdjResult {
  rawSuggestedDoseMg: number;
  suggestedDoseMg: number;
  ratio: number;
  nonlinearCaution: boolean;
  tableData: TableData;
}

export function computePosaconazoleDoseAdj(input: {
  doseMg: number;
  cminMgL: number;
  targetMgL: number;
}): Result<PosaconazoleDoseAdjResult> {
  const { doseMg, cminMgL, targetMgL } = input ?? {};
  if (![doseMg, cminMgL, targetMgL].every(Number.isFinite) || doseMg <= 0 || cminMgL <= 0 || targetMgL <= 0) {
    return { ok: false, error: "Current dose, measured trough, and target trough must be finite and > 0." };
  }
  const ratio = targetMgL / cminMgL;
  const rawSuggestedDoseMg = doseMg * ratio;
  // sweep196: cap the suggested dose at 300 mg/day (standard DR-tablet/IV
  // maximum); the raw proportion is unbounded as trough -> 0
  // (300 mg at Cmin 0.01 targeting 1.0 suggested 30,000 mg/day).
  const suggestedDoseMg = Math.min(300, rawSuggestedDoseMg);
  const nonlinearCaution = ratio > 2 || ratio < 0.5;

  const tableData: TableData = {
    columns: ["Posaconazole Dose Adjustment", "Value"],
    rows: [
      ["Proportional Ratio", `${ratio.toFixed(2)}x`],
      ["Uncapped Proportion", `${rawSuggestedDoseMg.toFixed(0)} mg/day`],
      ["Suggested Daily Dose (cap 300)", `${suggestedDoseMg.toFixed(0)} mg/day`],
      ["PK Caution", nonlinearCaution ? "Large adjustment; verify absorption/formulation" : "Within linear check range"],
    ],
  };
  return finiteOk({ ok: true, rawSuggestedDoseMg, suggestedDoseMg, ratio, nonlinearCaution, tableData });
}

export interface ItraconazoleSumResult {
  activeSumMgL: number;
  metabolicRatio: number;
  status: "Subtherapeutic" | "Prophylaxis Target Met" | "Treatment Target Met";
  tableData: TableData;
}

export function computeItraconazoleSum(input: {
  itraMgL: number;
  hydroxyMgL: number;
}): Result<ItraconazoleSumResult> {
  const { itraMgL, hydroxyMgL } = input ?? {};
  if (![itraMgL, hydroxyMgL].every(Number.isFinite) || itraMgL < 0 || hydroxyMgL < 0) {
    return { ok: false, error: "Itraconazole and hydroxy-itraconazole levels must be finite and >= 0 mg/L." };
  }
  const activeSumMgL = itraMgL + hydroxyMgL;
  const metabolicRatio = itraMgL > 0 ? hydroxyMgL / itraMgL : 0;
  const status: ItraconazoleSumResult["status"] =
    activeSumMgL >= 2.0 ? "Treatment Target Met"
      : activeSumMgL >= 1.0 ? "Prophylaxis Target Met"
      : "Subtherapeutic";

  const tableData: TableData = {
    columns: ["Itraconazole Active Moiety", "Value"],
    rows: [
      ["Itra + Hydroxy Sum", `${activeSumMgL.toFixed(2)} mg/L`],
      ["Hydroxy / Parent Ratio", itraMgL > 0 ? metabolicRatio.toFixed(2) : "n/a (parent=0)"],
      ["Target Status", status],
    ],
  };
  return finiteOk({ ok: true, activeSumMgL, metabolicRatio, status, tableData });
}
