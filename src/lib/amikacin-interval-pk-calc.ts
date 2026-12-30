// Amikacin extended-interval dosing, two-point ke/t1/2 & Cmax/MIC (Roadmap D4-265).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface AmikStartResult {
  doseMg: number;
  tableData: TableData;
}

export function computeAmikStartDose(input: {
  weightKg: number;
  mgPerKg?: number;
}): Result<AmikStartResult> {
  const weightKg = input?.weightKg;
  const mgPerKg = input?.mgPerKg ?? 15;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(mgPerKg) || mgPerKg <= 0) {
    return { ok: false, error: "Require weight > 0 kg and mg/kg > 0." };
  }
  const doseMg = weightKg * mgPerKg;
  const tableData: TableData = {
    columns: ["Amikacin Extended-Interval Dose", "Value"],
    rows: [
      ["Weight / Regimen", `${weightKg} kg × ${mgPerKg} mg/kg`],
      ["Calculated Dose (q24h)", `${doseMg.toPrecision(4)} mg`],
    ],
  };
  return finiteOk({ ok: true, doseMg, tableData });
}

export interface AmikKeResult {
  kePerHr: number;
  tHalfHr: number;
  cMaxPeak: number;
  tableData: TableData;
}

export function computeAmikTwoPointKe(input: {
  c1: number;
  t1Hr: number;
  c2: number;
  t2Hr: number;
}): Result<AmikKeResult> {
  const { c1, t1Hr, c2, t2Hr } = input ?? {};
  if (
    ![c1, t1Hr, c2, t2Hr].every(Number.isFinite) ||
    c1 <= 0 || c2 <= 0 || c2 >= c1 || t2Hr <= t1Hr || t1Hr < 0
  ) {
    return { ok: false, error: "Require c1 > c2 > 0 and t2 > t1 >= 0." };
  }
  // log(c1) - log(c2), not log(c1/c2): the ratio overflows to Infinity
  // (ke = Infinity, t1/2 = 0, Cmax NaN at t1 = 0) for extreme pairs.
  const kePerHr = (Math.log(c1) - Math.log(c2)) / (t2Hr - t1Hr);
  const tHalfHr = Math.LN2 / kePerHr;
  const cMaxPeak = c1 * Math.exp(kePerHr * t1Hr);
  const tableData: TableData = {
    columns: ["Amikacin Two-Point PK", "Value"],
    rows: [
      ["Elimination k_e", `${kePerHr.toFixed(4)} h⁻¹`],
      ["Half-life (t½)", `${tHalfHr.toFixed(2)} h`],
      ["Extrapolated Cmax (t=0)", `${cMaxPeak.toFixed(2)} mg/L`],
    ],
  };
  return finiteOk({ ok: true, kePerHr, tHalfHr, cMaxPeak, tableData });
}

export interface AmikCmaxMicResult {
  ratio: number;
  attained: boolean;
  tableData: TableData;
}

export function computeAmikCmaxMic(input: {
  cMaxMgL: number;
  micMgL: number;
  targetRatio?: number;
}): Result<AmikCmaxMicResult> {
  const cMaxMgL = input?.cMaxMgL;
  const micMgL = input?.micMgL;
  const targetRatio = input?.targetRatio ?? 10;
  if (
    !Number.isFinite(cMaxMgL) || cMaxMgL <= 0 ||
    !Number.isFinite(micMgL) || micMgL <= 0 ||
    !Number.isFinite(targetRatio) || targetRatio <= 0
  ) {
    return { ok: false, error: "Require Cmax, MIC, and target ratio > 0." };
  }
  const ratio = cMaxMgL / micMgL;
  const attained = ratio >= targetRatio;
  const tableData: TableData = {
    columns: ["Amikacin Cmax / MIC Target", "Value"],
    rows: [
      ["Cmax / MIC Ratio", ratio.toFixed(1)],
      [`Target (>= ${targetRatio})`, attained ? "ATTAINED" : "BELOW TARGET"],
    ],
  };
  return finiteOk({ ok: true, ratio, attained, tableData });
}
