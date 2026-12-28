// Covalent Inhibitor kinact/KI, Pre-Steady Burst Titration & IC50 Shift (Roadmap D4-139).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface KinactKiResult {
  efficiencyM1S1: number;
  tHalfAtKiSec: number;
  kObsAtConc: number;
  tableData: TableData;
}

export function computeKinactKiHyperbolic(input: {
  kInactPerSec: number;
  kiUm: number;
  concUm?: number;
}): Result<KinactKiResult> {
  const { kInactPerSec, kiUm } = input ?? {};
  const concUm = input?.concUm ?? kiUm;
  if ([kInactPerSec, kiUm, concUm].some((v) => !Number.isFinite(v)) || kInactPerSec <= 0 || kiUm <= 0 || concUm < 0) {
    return { ok: false, error: "Require k_inact > 0, K_I > 0, and [I] >= 0." };
  }
  const efficiencyM1S1 = kInactPerSec / (kiUm * 1e-6);
  const tHalfAtKiSec = Math.LN2 / (0.5 * kInactPerSec);
  const kObsAtConc = (kInactPerSec * concUm) / (kiUm + concUm);
  const tableData: TableData = {
    columns: ["Covalent Metric", "Value"],
    rows: [
      ["k_inact / K_I (M⁻¹s⁻¹)", efficiencyM1S1.toExponential(3)],
      ["t½ inactivation at [I]=K_I", `${tHalfAtKiSec.toFixed(1)} s`],
      [`k_obs at ${concUm} µM`, `${kObsAtConc.toExponential(3)} s⁻¹`],
    ],
  };
  return { ok: true, efficiencyM1S1, tHalfAtKiSec, kObsAtConc, tableData };
}

export interface PresteadyBurstResult {
  activeSiteFracPct: number;
  kCatPerSec: number;
  burstHalfLifeSec: number;
  tableData: TableData;
}

export function computePresteadyBurstSite(input: {
  burstAmplitudeUm: number;
  nominalEnzymeUm: number;
  burstRatePerSec: number;
  steadyStateRateUmS: number;
}): Result<PresteadyBurstResult> {
  const { burstAmplitudeUm, nominalEnzymeUm, burstRatePerSec, steadyStateRateUmS } = input ?? {};
  if ([burstAmplitudeUm, nominalEnzymeUm, burstRatePerSec, steadyStateRateUmS].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All burst titration inputs must be positive finite numbers." };
  }
  const activeSiteFracPct = (burstAmplitudeUm / nominalEnzymeUm) * 100;
  const kCatPerSec = steadyStateRateUmS / burstAmplitudeUm;
  const burstHalfLifeSec = Math.LN2 / burstRatePerSec;
  const tableData: TableData = {
    columns: ["Burst Metric", "Value"],
    rows: [
      ["Active-site fraction", `${activeSiteFracPct.toFixed(1)}%`],
      ["True k_cat (v_ss / A)", `${kCatPerSec.toFixed(3)} s⁻¹`],
      ["Burst phase t½", `${burstHalfLifeSec.toFixed(3)} s`],
    ],
  };
  return { ok: true, activeSiteFracPct, kCatPerSec, burstHalfLifeSec, tableData };
}

export interface TimeDepShiftResult {
  foldShift: number;
  timeDependentFlag: boolean;
  tableData: TableData;
}

export function computeTimeDepIc50Shift(input: {
  ic50NoPreinc: number;
  ic50Preinc: number;
  preincMin: number;
}): Result<TimeDepShiftResult> {
  const { ic50NoPreinc, ic50Preinc, preincMin } = input ?? {};
  if ([ic50NoPreinc, ic50Preinc, preincMin].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "IC50 values and pre-incubation time must be positive." };
  }
  const foldShift = ic50NoPreinc / ic50Preinc;
  const timeDependentFlag = foldShift >= 2.0;
  const tableData: TableData = {
    columns: ["TDI / Shift Check", "Value"],
    rows: [
      ["IC50 fold shift", `${foldShift.toFixed(2)}×`],
      ["Pre-incubation", `${preincMin.toFixed(0)} min`],
      ["Flag (>= 2×)", timeDependentFlag ? "TIME-DEPENDENT" : "REVERSIBLE / WEAK"],
    ],
  };
  return { ok: true, foldShift, timeDependentFlag, tableData };
}
