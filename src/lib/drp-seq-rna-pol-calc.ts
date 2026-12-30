// DRB-seq RNA Pol II elongation calculator (Roadmap D4-292).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDrbElongationRate(input: { distanceKb: number; timeMin: number }): Result<{ kbPerMin: number; tableData: TableData }> {
  const { distanceKb, timeMin } = input ?? {};
  if (![distanceKb, timeMin].every(Number.isFinite) || distanceKb <= 0 || timeMin <= 0) return { ok: false, error: "Distance and time must be > 0." };
  const kbPerMin = distanceKb / timeMin;
  return finiteOk({ ok: true, kbPerMin, tableData: { columns: ["DRB Elongation Rate", "Value"], rows: [["Pol II Velocity", `${kbPerMin.toFixed(2)} kb/min`]] } });
}
export function computeDrbTreatmentMix(input: { cultureMl: number; targetUm?: number; stockMm?: number }): Result<{ drbUl: number; tableData: TableData }> {
  const ml = input?.cultureMl; const tgt = input?.targetUm ?? 100; const stk = input?.stockMm ?? 100;
  if (![ml, tgt, stk].every(Number.isFinite) || ml <= 0 || tgt <= 0 || stk <= 0 || tgt >= stk * 1000) return { ok: false, error: "Culture volume and concentrations must be > 0 and target (uM) below stock (mM x 1000)." };
  const drbUl = (ml * tgt) / stk;
  return finiteOk({ ok: true, drbUl, tableData: { columns: ["DRB Treatment Prep", "Volume"], rows: [[`DRB Stock (${stk} mM)`, `${drbUl.toFixed(1)} µL`]] } });
}
export function computeDrbWashoutWindow(input: { kbPerMin: number; releaseMin: number }): Result<{ waveFrontKb: number; tableData: TableData }> {
  const { kbPerMin, releaseMin } = input ?? {};
  if (![kbPerMin, releaseMin].every(Number.isFinite) || kbPerMin <= 0 || releaseMin <= 0) return { ok: false, error: "Velocity and release time must be > 0." };
  const waveFrontKb = kbPerMin * releaseMin;
  return finiteOk({ ok: true, waveFrontKb, tableData: { columns: ["DRB Washout Wave", "Value"], rows: [["Expected Wave-Front", `${waveFrontKb.toFixed(1)} kb`]] } });
}
