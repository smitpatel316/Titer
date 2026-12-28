// PK/PD Effect Compartment (Sheiner ke0), Indirect Response & Driver Indices (Roadmap D4-123).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BiophaseKe0Result {
  tHalfKe0: number;
  tMaxEffect: number;
  ceAtTime: number;
  effectAtTimePct: number;
  tableData: TableData;
}

export function computeBiophaseKe0Lag(input: {
  c0: number;
  ke: number;
  ke0: number;
  ec50: number;
  hillN?: number;
  timeH: number;
}): Result<BiophaseKe0Result> {
  const { c0, ke, ke0, ec50, timeH } = input ?? {};
  const hillN = input?.hillN ?? 1;
  if ([c0, ke, ke0, ec50, hillN, timeH].some((v) => !Number.isFinite(v)) || c0 <= 0 || ke <= 0 || ke0 <= 0 || ec50 <= 0 || hillN <= 0 || timeH < 0) {
    return { ok: false, error: "Require positive finite c0, ke, ke0, ec50, hillN and timeH >= 0." };
  }
  const tHalfKe0 = Math.LN2 / ke0;
  const nearEq = Math.abs(ke0 - ke) < 1e-6;
  const ceAtTime = nearEq
    ? c0 * ke0 * timeH * Math.exp(-ke * timeH)
    : (c0 * ke0 / (ke0 - ke)) * (Math.exp(-ke * timeH) - Math.exp(-ke0 * timeH));
  const tMaxEffect = nearEq ? 1 / ke : Math.log(ke0 / ke) / (ke0 - ke);
  const ceN = Math.pow(Math.max(0, ceAtTime), hillN);
  const effectAtTimePct = (ceN / (ceN + Math.pow(ec50, hillN))) * 100;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Equilibration t½ (ke0)", tHalfKe0.toFixed(2)],
      ["Effect t_max", tMaxEffect.toFixed(2)],
      [`C_e(t=${timeH})`, ceAtTime.toFixed(3)],
      ["Hill effect (% Emax)", `${effectAtTimePct.toFixed(1)}%`],
    ],
  };
  return { ok: true, tHalfKe0, tMaxEffect, ceAtTime, effectAtTimePct, tableData };
}

export interface IndirectTurnoverResult {
  r0Baseline: number;
  rSteadyState: number;
  turnoverHalfLife: number;
  changePct: number;
  tableData: TableData;
}

export function computeIndirectTurnoverPd(input: {
  kIn: number;
  kOut: number;
  modeType: "inhibition" | "stimulation";
  maxFrac: number;
  conc: number;
  ic50OrEc50: number;
}): Result<IndirectTurnoverResult> {
  const { kIn, kOut, modeType, maxFrac, conc, ic50OrEc50 } = input ?? {};
  if ([kIn, kOut, maxFrac, conc, ic50OrEc50].some((v) => !Number.isFinite(v)) || kIn <= 0 || kOut <= 0 || maxFrac < 0 || conc < 0 || ic50OrEc50 <= 0) {
    return { ok: false, error: "Require positive kIn, kOut, IC50/EC50 and non-negative maxFrac, conc." };
  }
  if (modeType === "inhibition" && maxFrac > 1) {
    return { ok: false, error: "Inhibition I_max must be in [0, 1]." };
  }
  const r0Baseline = kIn / kOut;
  const frac = (maxFrac * conc) / (ic50OrEc50 + conc);
  const rSteadyState = modeType === "inhibition" ? r0Baseline * (1 - frac) : r0Baseline * (1 + frac);
  const turnoverHalfLife = Math.LN2 / kOut;
  const changePct = ((rSteadyState - r0Baseline) / r0Baseline) * 100;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Baseline R_0 (k_in/k_out)", r0Baseline.toFixed(3)],
      ["Steady-state R_ss", rSteadyState.toFixed(3)],
      ["% change from baseline", `${changePct.toFixed(1)}%`],
      ["Turnover t½ (ln2/k_out)", turnoverHalfLife.toFixed(2)],
    ],
  };
  return { ok: true, r0Baseline, rSteadyState, turnoverHalfLife, changePct, tableData };
}

export interface PkpdDriverIndexResult {
  fCmaxOverMic: number;
  fAucOverMic: number;
  fTimeAboveMicPct: number;
  tableData: TableData;
}

export function computePkpdDriverIndex(input: {
  cMaxTotal: number;
  auc24Total: number;
  fu: number;
  mic: number;
  tauH: number;
  tHalfH: number;
}): Result<PkpdDriverIndexResult> {
  const { cMaxTotal, auc24Total, fu, mic, tauH, tHalfH } = input ?? {};
  if ([cMaxTotal, auc24Total, fu, mic, tauH, tHalfH].some((v) => !Number.isFinite(v) || v <= 0) || fu > 1) {
    return { ok: false, error: "Require positive finite PK/PD values with fu in (0, 1]." };
  }
  const fCmax = cMaxTotal * fu;
  const fCmaxOverMic = fCmax / mic;
  const fAucOverMic = (auc24Total * fu) / mic;
  const ke = Math.LN2 / tHalfH;
  const tAbove = fCmax <= mic ? 0 : Math.min(tauH, Math.log(fCmax / mic) / ke);
  const fTimeAboveMicPct = (tAbove / tauH) * 100;
  const tableData: TableData = {
    columns: ["PK/PD Driver", "Value"],
    rows: [
      ["fCmax / MIC", fCmaxOverMic.toFixed(2)],
      ["fAUC24 / MIC", fAucOverMic.toFixed(2)],
      ["fT > MIC (% of τ)", `${fTimeAboveMicPct.toFixed(1)}%`],
    ],
  };
  return { ok: true, fCmaxOverMic, fAucOverMic, fTimeAboveMicPct, tableData };
}
