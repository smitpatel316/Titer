// FRAP: diffusion coefficient from recovery half-time (Soumpasis),
// mobile fraction, and recovery curve value (Roadmap D4-162).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const finite = (vals: number[]) => vals.every(Number.isFinite);
const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface FrapDiffusionResult { diffusionUm2S: number; tableData: TableData }
export function computeFrapDiffusion(input: { halfTimeS: number; bleachRadiusUm?: number }): Result<FrapDiffusionResult> {
  const halfTimeS = input?.halfTimeS;
  const bleachRadiusUm = input?.bleachRadiusUm ?? 2;
  if ([halfTimeS, bleachRadiusUm].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Half-time and bleach radius must be positive." };
  }
  // Soumpasis: D = 0.224 * r^2 / t_half for a circular bleach spot.
  const diffusionUm2S = 0.224 * (bleachRadiusUm / halfTimeS) * bleachRadiusUm;
  if (!finite([diffusionUm2S])) return { ok: false, error: NOT_FINITE };
  return { ok: true, diffusionUm2S, tableData: {
    columns: ["FRAP diffusion coefficient", "Value"],
    rows: [["D = 0.224 r^2 / t_half", `${diffusionUm2S.toPrecision(4)} um^2/s`],
           ["Assumptions", `Bleach radius ${bleachRadiusUm} um, circular spot, diffusion-only recovery (Soumpasis)`]],
  } };
}

export interface MobileFractionResult { mobilePct: number; tableData: TableData }
export function computeFrapMobileFraction(input: { fInfinity: number; fPre?: number; fPost?: number }): Result<MobileFractionResult> {
  const fInfinity = input?.fInfinity;
  const fPre = input?.fPre ?? 100;
  const fPost = input?.fPost ?? 20;
  if ([fInfinity, fPre, fPost].some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Fluorescence levels must be finite and non-negative." };
  }
  if (!(fPre > fPost)) return { ok: false, error: "Pre-bleach fluorescence must exceed post-bleach." };
  if (fInfinity < fPost || fInfinity > fPre) {
    return { ok: false, error: "Plateau fluorescence must lie between post- and pre-bleach levels." };
  }
  const mobilePct = ((fInfinity - fPost) / (fPre - fPost)) * 100;
  if (!finite([mobilePct])) return { ok: false, error: NOT_FINITE };
  return { ok: true, mobilePct, tableData: {
    columns: ["FRAP mobile fraction", "Value"],
    rows: [["Mobile fraction", `${mobilePct.toPrecision(4)}%`],
           ["Immobile fraction", `${(100 - mobilePct).toPrecision(4)}%`],
           ["Assumptions", `F_pre=${fPre}, F_post=${fPost} (same units as plateau)`]],
  } };
}

export interface RecoveryCurveResult { fluorescence: number; tableData: TableData }
export function computeFrapRecovery(input: { timeS: number; halfTimeS?: number; fPre?: number; fPost?: number; fInfinity?: number }): Result<RecoveryCurveResult> {
  const timeS = input?.timeS;
  const halfTimeS = input?.halfTimeS ?? 10;
  const fPre = input?.fPre ?? 100;
  const fPost = input?.fPost ?? 20;
  const fInfinity = input?.fInfinity ?? 80;
  if (!Number.isFinite(timeS) || timeS < 0) return { ok: false, error: "Time must be finite and non-negative." };
  if ([halfTimeS, fPre, fPost, fInfinity].some((v) => !Number.isFinite(v)) || halfTimeS <= 0) {
    return { ok: false, error: "Half-time must be positive and fluorescence levels finite." };
  }
  if ([fPre, fPost, fInfinity].some((v) => v < 0)) {
    return { ok: false, error: "Fluorescence levels must be non-negative." };
  }
  if (!(fPre > fPost)) return { ok: false, error: "Pre-bleach fluorescence must exceed post-bleach." };
  if (fInfinity < fPost || fInfinity > fPre) {
    return { ok: false, error: "Plateau fluorescence must lie between post- and pre-bleach levels." };
  }
  const fluorescence = fPost + (fInfinity - fPost) * (1 - Math.exp((-Math.LN2 * timeS) / halfTimeS));
  if (!finite([fluorescence])) return { ok: false, error: NOT_FINITE };
  return { ok: true, fluorescence, tableData: {
    columns: ["FRAP recovery curve", "Value"],
    rows: [["Fluorescence at t", fluorescence.toPrecision(4)],
           ["Assumptions", `Single-exponential recovery, t_half=${halfTimeS} s, F_post=${fPost}, plateau=${fInfinity}, F_pre=${fPre}`]],
  } };
}
