// Allosteric Ternary Complex Model (ATCM) Affinity, Ceiling Schild & Efficacy (Roadmap D4-145).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface AtcmAffinityResult {
  appKdNm: number;
  foldShift: number;
  tableData: TableData;
}

export function computeAtcmAffinityShift(input: {
  kdANm: number;
  kbNm: number;
  modulatorConcNm: number;
  alpha: number;
}): Result<AtcmAffinityResult> {
  const { kdANm, kbNm, modulatorConcNm, alpha } = input ?? {};
  if ([kdANm, kbNm, modulatorConcNm, alpha].some((v) => !Number.isFinite(v)) || kdANm <= 0 || kbNm <= 0 || modulatorConcNm < 0 || alpha <= 0) {
    return { ok: false, error: "Require Kd, Kb, alpha > 0 and [B] >= 0." };
  }
  const foldShift = (1 + modulatorConcNm / kbNm) / (1 + (alpha * modulatorConcNm) / kbNm);
  const appKdNm = kdANm * foldShift;
  const tableData: TableData = {
    columns: ["ATCM Affinity Shift", "Value"],
    rows: [
      ["Apparent orthosteric Kd'", `${appKdNm.toFixed(2)} nM`],
      ["Fold shift (Kd' / Kd)", `${foldShift.toFixed(2)}×`],
      ["Cooperativity type", alpha > 1 ? "PAM (α > 1)" : alpha < 1 ? "NAM (α < 1)" : "Neutral (α = 1)"],
    ],
  };
  return { ok: true, appKdNm, foldShift, tableData };
}

export interface SchildCeilingResult {
  maxDoseRatio: number;
  pKb: number;
  tableData: TableData;
}

export function computeSchildCeilingAlpha(input: {
  kbNm: number;
  alpha: number;
}): Result<SchildCeilingResult> {
  const { kbNm, alpha } = input ?? {};
  if (!Number.isFinite(kbNm) || kbNm <= 0 || !Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Require Kb > 0 and NAM cooperativity 0 < α < 1." };
  }
  const maxDoseRatio = 1 / alpha;
  const pKb = -Math.log10(kbNm * 1e-9);
  const tableData: TableData = {
    columns: ["Allosteric Ceiling Schild", "Value"],
    rows: [
      ["Maximum dose ratio (1/α)", `${maxDoseRatio.toFixed(2)}×`],
      ["pKb (-log10 Kb [M])", pKb.toFixed(2)],
    ],
  };
  return { ok: true, maxDoseRatio, pKb, tableData };
}

export interface AllostericEfficacyResult {
  alphaBeta: number;
  relativeEmMax: number;
  tableData: TableData;
}

export function computeAllostericEfficacyAb(input: {
  alpha: number;
  beta: number;
  modulatorConcNm: number;
  kbNm: number;
}): Result<AllostericEfficacyResult> {
  const { alpha, beta, modulatorConcNm, kbNm } = input ?? {};
  if ([alpha, beta, modulatorConcNm, kbNm].some((v) => !Number.isFinite(v)) || alpha <= 0 || beta <= 0 || kbNm <= 0 || modulatorConcNm < 0) {
    return { ok: false, error: "Require alpha, beta, Kb > 0 and [B] >= 0." };
  }
  const alphaBeta = alpha * beta;
  const bRatio = modulatorConcNm / kbNm;
  const relativeEmMax = (1 + alphaBeta * bRatio) / (1 + alpha * bRatio);
  const tableData: TableData = {
    columns: ["Operational Efficacy (αβ)", "Value"],
    rows: [
      ["Composite cooperativity αβ", alphaBeta.toFixed(2)],
      ["Relative max response factor", `${relativeEmMax.toFixed(2)}×`],
    ],
  };
  return { ok: true, alphaBeta, relativeEmMax, tableData };
}