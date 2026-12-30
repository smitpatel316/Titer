// Isoniazid & rifampin TB TDM calculator (Roadmap D4-283).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface InhPeakResult {
  status: "Low (<3 mg/L)" | "Therapeutic (3-6 mg/L)" | "High (>6 mg/L)";
  tableData: TableData;
}

export function computeInhC2hrCheck(input: {
  c2hrMgL: number;
}): Result<InhPeakResult> {
  const c2 = input?.c2hrMgL;
  if (!Number.isFinite(c2) || c2 < 0) {
    return { ok: false, error: "INH 2-hr level must be finite and >= 0 mg/L." };
  }
  const status: InhPeakResult["status"] =
    c2 < 3 ? "Low (<3 mg/L)" : c2 <= 6 ? "Therapeutic (3-6 mg/L)" : "High (>6 mg/L)";
  const tableData: TableData = {
    columns: ["Isoniazid 2-hr TDM", "Value"],
    rows: [
      ["Measured C2h", `${c2.toFixed(2)} mg/L`],
      ["Target Status", status],
    ],
  };
  return finiteOk({ ok: true, status, tableData });
}

export interface RifPeakResult {
  status: "Low (<8 mg/L)" | "Therapeutic (8-24 mg/L)" | "High (>24 mg/L)";
  delayedAbsorption: boolean;
  tableData: TableData;
}

export function computeRifC2hrCheck(input: {
  c2hrMgL: number;
  c6hrMgL?: number;
}): Result<RifPeakResult> {
  const c2 = input?.c2hrMgL;
  const c6 = input?.c6hrMgL;
  if (!Number.isFinite(c2) || c2 < 0 || (c6 !== undefined && (!Number.isFinite(c6) || c6 < 0))) {
    return { ok: false, error: "RIF levels must be finite and >= 0 mg/L." };
  }
  const status: RifPeakResult["status"] =
    c2 < 8 ? "Low (<8 mg/L)" : c2 <= 24 ? "Therapeutic (8-24 mg/L)" : "High (>24 mg/L)";
  const delayedAbsorption = c6 !== undefined && c6 > c2;
  const tableData: TableData = {
    columns: ["Rifampin 2-hr/6-hr TDM", "Value"],
    rows: [
      ["Measured C2h", `${c2.toFixed(2)} mg/L`],
      ["Status", status],
      ["Absorption Flag", delayedAbsorption ? "Delayed (C6h > C2h)" : "No delay flagged"],
    ],
  };
  return finiteOk({ ok: true, status, delayedAbsorption, tableData });
}

export interface TbWeightBandResult {
  inhMg: number;
  rifMg: number;
  tableData: TableData;
}

export function computeTbWeightBand(input: {
  weightKg: number;
}): Result<TbWeightBandResult> {
  const w = input?.weightKg;
  if (!Number.isFinite(w) || w < 25) {
    return { ok: false, error: "Adult weight band requires weightKg >= 25 kg." };
  }
  // sweep196: flat bands overdosed light adults (25 kg -> RIF 450 mg =
  // 18 mg/kg) and the >70 branch was dead. Use standard mg/kg with caps:
  // INH 5 mg/kg (max 300), RIF 10 mg/kg (max 600).
  const inhMg = Math.min(300, Math.round(5 * w));
  const rifMg = Math.min(600, Math.round(10 * w));
  const tableData: TableData = {
    columns: ["Adult TB Weight Band", "Daily Dose"],
    rows: [
      ["Isoniazid (INH)", `${inhMg} mg/day`],
      ["Rifampin (RIF)", `${rifMg} mg/day`],
    ],
  };
  return finiteOk({ ok: true, inhMg, rifMg, tableData });
}
