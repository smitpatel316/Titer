// FDA / ICH M12 Static Drug-Drug Interaction (DDI) Risk Flags: R1, R1,gut, R2 (TDI), R3 (Induction) (Roadmap D4-117).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface R1ReversibleResult {
  r1: number;
  r1Gut: number | null;
  flagSystemic: boolean;
  flagGut: boolean;
  tableData: TableData;
}

export function computeR1Reversible(input: {
  iMaxUM: number;
  kiUM: number;
  iGutUM?: number;
}): Result<R1ReversibleResult> {
  const { iMaxUM, kiUM, iGutUM } = input ?? {};
  if (!Number.isFinite(iMaxUM) || iMaxUM < 0 || !Number.isFinite(kiUM) || kiUM <= 0) {
    return { ok: false, error: "iMaxUM >= 0 and kiUM > 0 required." };
  }
  if (iGutUM !== undefined && (!Number.isFinite(iGutUM) || iGutUM < 0)) {
    return { ok: false, error: "iGutUM must be >= 0." };
  }
  const r1 = 1 + iMaxUM / kiUM;
  const r1Gut = iGutUM !== undefined ? 1 + iGutUM / kiUM : null;
  const flagSystemic = r1 >= 1.02;
  const flagGut = r1Gut !== null && r1Gut >= 11;
  const tableData: TableData = {
    columns: ["Metric", "Value", "ICH M12 Cutoff"],
    rows: [
      ["R₁ (systemic)", r1.toFixed(4), flagSystemic ? "Flag (≥ 1.02)" : "Clear (< 1.02)"],
      ["R₁,gut (intestinal)", r1Gut === null ? "—" : r1Gut.toFixed(2), r1Gut === null ? "N/A" : flagGut ? "Flag (≥ 11)" : "Clear (< 11)"],
    ],
  };
  return { ok: true, r1, r1Gut, flagSystemic, flagGut, tableData };
}

export interface R2TdiResult {
  kObsPerMin: number;
  r2: number;
  flagged: boolean;
  tableData: TableData;
}

export function computeR2TdiMbi(input: {
  kInactPerMin: number;
  kI_uM: number;
  iMaxUM: number;
  kDegPerMin?: number;
}): Result<R2TdiResult> {
  const { kInactPerMin, kI_uM, iMaxUM, kDegPerMin = 0.00032 } = input ?? {};
  if (!Number.isFinite(kInactPerMin) || kInactPerMin < 0 || !Number.isFinite(kI_uM) || kI_uM <= 0 || !Number.isFinite(iMaxUM) || iMaxUM < 0 || !Number.isFinite(kDegPerMin) || kDegPerMin <= 0) {
    return { ok: false, error: "Require k_inact>=0, I_max>=0, K_I>0, and k_deg>0." };
  }
  const iEff = 5 * iMaxUM;
  const kObsPerMin = (kInactPerMin * iEff) / (kI_uM + iEff);
  const r2 = (kObsPerMin + kDegPerMin) / kDegPerMin;
  const flagged = r2 >= 1.25;
  const tableData: TableData = {
    columns: ["Metric", "Value", "ICH M12 Cutoff"],
    rows: [
      ["k_obs at 5×I_max (min⁻¹)", kObsPerMin.toExponential(3), "—"],
      ["R₂ (TDI ratio)", r2.toFixed(3), flagged ? "Flag (≥ 1.25)" : "Clear (< 1.25)"],
    ],
  };
  return { ok: true, kObsPerMin, r2, flagged, tableData };
}

export interface R3InductionResult {
  r3: number;
  flagged: boolean;
  tableData: TableData;
}

export function computeR3Induction(input: {
  eMaxFold: number;
  ec50uM: number;
  iMaxUM: number;
  dScale?: number;
}): Result<R3InductionResult> {
  const { eMaxFold, ec50uM, iMaxUM, dScale = 1 } = input ?? {};
  if (!Number.isFinite(eMaxFold) || eMaxFold < 0 || !Number.isFinite(ec50uM) || ec50uM <= 0 || !Number.isFinite(iMaxUM) || iMaxUM < 0 || !Number.isFinite(dScale) || dScale <= 0) {
    return { ok: false, error: "Require E_max>=0, I_max>=0, EC50>0, and dScale>0." };
  }
  const iEff = 10 * iMaxUM;
  const r3 = 1 / (1 + (dScale * eMaxFold * iEff) / (ec50uM + iEff));
  const flagged = r3 <= 0.8;
  const tableData: TableData = {
    columns: ["Metric", "Value", "ICH M12 Cutoff"],
    rows: [
      ["R₃ (induction ratio)", r3.toFixed(4), flagged ? "Flag (≤ 0.80)" : "Clear (> 0.80)"],
    ],
  };
  return { ok: true, r3, flagged, tableData };
}
