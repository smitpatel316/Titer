// Saturable Michaelis-Menten nonlinear steady-state PK (Roadmap D4-227).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface NonlinearCssResult {
  cssMgL: number;
  saturationRatio: number;
  tableData: TableData;
}

export function computeNonlinearCss(input: {
  doseRateMgDay: number;
  vmaxMgDay: number;
  kmMgL: number;
  fBio?: number;
}): Result<NonlinearCssResult> {
  const doseRateMgDay = input?.doseRateMgDay;
  const vmaxMgDay = input?.vmaxMgDay;
  const kmMgL = input?.kmMgL;
  const fBio = input?.fBio ?? 1;
  if ([doseRateMgDay, vmaxMgDay, kmMgL, fBio].some((v) => !Number.isFinite(v) || v <= 0) || fBio > 1) {
    return { ok: false, error: "Require R₀, V_max, K_m > 0 and F in (0, 1]." };
  }
  const effectiveR0 = fBio * doseRateMgDay;
  if (effectiveR0 >= vmaxMgDay) {
    return { ok: false, error: `Effective dose rate (${effectiveR0.toFixed(1)} mg/day) meets/exceeds V_max (${vmaxMgDay} mg/day); no finite steady state.` };
  }
  const cssMgL = (kmMgL * effectiveR0) / (vmaxMgDay - effectiveR0);
  const saturationRatio = effectiveR0 / vmaxMgDay;
  if (!Number.isFinite(cssMgL)) {
    return { ok: false, error: "Steady-state C_ss is not finite (overflow near V_max)." };
  }

  const tableData: TableData = {
    columns: ["Michaelis-Menten Steady-State C_ss", "Value"],
    rows: [
      ["Predicted C_ss", `${cssMgL.toFixed(3)} mg/L`],
      ["Capacity Utilization (F·R₀ / V_max)", `${(saturationRatio * 100).toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, cssMgL, saturationRatio, tableData });
}

export interface TargetCssDoseResult {
  doseRateMgDay: number;
  apparentClearanceLDay: number;
  tableData: TableData;
}

export function computeDoseForTargetCss(input: {
  targetCssMgL: number;
  vmaxMgDay: number;
  kmMgL: number;
  fBio?: number;
}): Result<TargetCssDoseResult> {
  const targetCssMgL = input?.targetCssMgL;
  const vmaxMgDay = input?.vmaxMgDay;
  const kmMgL = input?.kmMgL;
  const fBio = input?.fBio ?? 1;
  if ([targetCssMgL, vmaxMgDay, kmMgL, fBio].some((v) => !Number.isFinite(v) || v <= 0) || fBio > 1) {
    return { ok: false, error: "Require target C_ss, V_max, K_m > 0 and F in (0, 1]." };
  }
  const doseRateMgDay = (vmaxMgDay * targetCssMgL) / (fBio * (kmMgL + targetCssMgL));
  const apparentClearanceLDay = vmaxMgDay / (kmMgL + targetCssMgL);
  if (!Number.isFinite(doseRateMgDay) || !Number.isFinite(apparentClearanceLDay)) {
    return { ok: false, error: "Dose rate for target C_ss is not finite (overflow)." };
  }

  const tableData: TableData = {
    columns: ["Dose Rate for Target C_ss", "Value"],
    rows: [
      ["Required Dose Rate R₀", `${doseRateMgDay.toFixed(2)} mg/day`],
      ["Apparent CL at C_ss", `${apparentClearanceLDay.toFixed(2)} L/day`],
    ],
  };

  return finiteOk({ ok: true, doseRateMgDay, apparentClearanceLDay, tableData });
}

export interface VmaxKmTwoDoseResult {
  vmaxMgDay: number;
  kmMgL: number;
  tableData: TableData;
}

export function computeVmaxKmTwoDose(input: {
  r1MgDay: number;
  css1MgL: number;
  r2MgDay: number;
  css2MgL: number;
}): Result<VmaxKmTwoDoseResult> {
  const { r1MgDay, css1MgL, r2MgDay, css2MgL } = input ?? {};
  if ([r1MgDay, css1MgL, r2MgDay, css2MgL].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Both dose rates and steady-state concentrations must be > 0." };
  }
  // Relative distinctness: absolute thresholds reject valid small-scale pairs.
  const relDiff = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b);
  if (relDiff(css1MgL, css2MgL) < 1e-12 || relDiff(r1MgDay, r2MgDay) < 1e-12) {
    return { ok: false, error: "The two dose-concentration pairs must be distinct." };
  }
  // R = Vmax - Km * (R / Css) -> linear in x = R/Css, y = R
  const x1 = r1MgDay / css1MgL;
  const x2 = r2MgDay / css2MgL;
  if (!Number.isFinite(x1) || !Number.isFinite(x2) || relDiff(x1, x2) < 1e-12) {
    return { ok: false, error: "Pairs have identical R/C_ss ratio (linear kinetics, cannot estimate K_m)." };
  }
  const slope = (r2MgDay - r1MgDay) / (x2 - x1);
  const kmMgL = -slope;
  const vmaxMgDay = r1MgDay + kmMgL * x1;
  if (!Number.isFinite(kmMgL) || !Number.isFinite(vmaxMgDay) || kmMgL <= 0 || vmaxMgDay <= 0) {
    return { ok: false, error: "Pairs do not yield positive physiological V_max and K_m." };
  }

  const tableData: TableData = {
    columns: ["Two-Dose Michaelis-Menten Fit", "Value"],
    rows: [
      ["Estimated V_max", `${vmaxMgDay.toFixed(2)} mg/day`],
      ["Estimated K_m", `${kmMgL.toFixed(3)} mg/L`],
    ],
  };

  return finiteOk({ ok: true, vmaxMgDay, kmMgL, tableData });
}
