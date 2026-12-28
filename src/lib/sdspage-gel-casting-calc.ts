// SDS-PAGE Gel Casting Recipes, kDa %T Selector & Gradient Solutions (Roadmap D4-124).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface GelLayerMix {
  acrylamideMl: number;
  trisMl: number;
  sds10Ml: number;
  aps10Ml: number;
  temedUl: number;
  waterMl: number;
}

export interface ResolvingStackingResult {
  resolvingTotalMl: number;
  stackingTotalMl: number;
  resolving: GelLayerMix;
  stacking: GelLayerMix;
  tableData: TableData;
}

function makeLayerMix(totalMl: number, targetPct: number, stockPct: number, trisFrac: number, temedUlPerMl: number): Result<GelLayerMix> {
  const acrylamideMl = (totalMl * targetPct) / stockPct;
  const trisMl = totalMl * trisFrac;
  const sds10Ml = totalMl * 0.01;
  const aps10Ml = totalMl * 0.01;
  const temedUl = totalMl * temedUlPerMl;
  const waterMl = totalMl - acrylamideMl - trisMl - sds10Ml - aps10Ml - temedUl / 1000;
  if (waterMl < 0) return { ok: false, error: `Requested ${targetPct}% gel exceeds ${stockPct}% stock capacity.` };
  return { ok: true, acrylamideMl, trisMl, sds10Ml, aps10Ml, temedUl, waterMl };
}

export function computeResolvingStackingMix(input: {
  gelCount: number;
  resolvingVolPerGelMl: number;
  stackingVolPerGelMl: number;
  resolvingPct: number;
  stackingPct?: number;
  stockAcrylamidePct?: 30 | 40;
}): Result<ResolvingStackingResult> {
  const { gelCount, resolvingVolPerGelMl, stackingVolPerGelMl, resolvingPct } = input ?? {};
  const stackingPct = input?.stackingPct ?? 4;
  const stockPct = input?.stockAcrylamidePct ?? 30;
  if ([gelCount, resolvingVolPerGelMl, stackingVolPerGelMl, resolvingPct, stackingPct, stockPct].some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All gel casting inputs must be finite." };
  }
  if (gelCount < 1 || resolvingVolPerGelMl <= 0 || stackingVolPerGelMl <= 0 || resolvingPct < 6 || resolvingPct > 20 || stackingPct < 3 || stackingPct > 6) {
    return { ok: false, error: "Require gelCount >= 1, resolving 6–20%, stacking 3–6%." };
  }
  const resolvingTotalMl = Math.floor(gelCount) * resolvingVolPerGelMl;
  const stackingTotalMl = Math.floor(gelCount) * stackingVolPerGelMl;
  const r = makeLayerMix(resolvingTotalMl, resolvingPct, stockPct, 0.25, 0.4);
  if (!r.ok) return r;
  // Stacking: 1.0 M Tris-HCl pH 6.8 at 0.125 v/v (0.125 M final);
  // resolving above uses 1.5 M Tris-HCl pH 8.8 at 0.25 v/v (0.375 M).
  const s = makeLayerMix(stackingTotalMl, stackingPct, stockPct, 0.125, 1.0);
  if (!s.ok) return s;

  const tableData: TableData = {
    columns: ["Component", `Resolving (${resolvingPct}%)`, `Stacking (${stackingPct}%)`],
    rows: [
      [`${stockPct}% Acrylamide/Bis (mL)`, r.acrylamideMl.toFixed(2), s.acrylamideMl.toFixed(2)],
      ["Tris-HCl buffer (mL) [res. 1.5 M pH 8.8 / stack. 1.0 M pH 6.8]", r.trisMl.toFixed(2), s.trisMl.toFixed(2)],
      ["10% SDS (mL)", r.sds10Ml.toFixed(2), s.sds10Ml.toFixed(2)],
      ["10% APS (mL)", r.aps10Ml.toFixed(2), s.aps10Ml.toFixed(2)],
      ["TEMED (µL)", r.temedUl.toFixed(1), s.temedUl.toFixed(1)],
      ["DI Water (mL)", r.waterMl.toFixed(2), s.waterMl.toFixed(2)],
    ],
  };

  return { ok: true, resolvingTotalMl, stackingTotalMl, resolving: r, stacking: s, tableData };
}

export interface TargetKdaResult {
  recommendedPct: string;
  bufferSystem: string;
  migrationRange: string;
  tableData: TableData;
}

export function computeTargetKdaSelector(input: { targetKda: number }): Result<TargetKdaResult> {
  const kda = input?.targetKda;
  if (!Number.isFinite(kda) || kda < 3 || kda > 500) {
    return { ok: false, error: "Target protein MW must be in [3, 500] kDa." };
  }
  let recommendedPct = "10%";
  let bufferSystem = "Tris-Glycine (Laemmli)";
  let migrationRange = "20–100 kDa";
  if (kda < 15) { recommendedPct = "16–20%"; bufferSystem = "Tris-Tricine"; migrationRange = "3–25 kDa"; }
  else if (kda < 30) { recommendedPct = "15%"; migrationRange = "10–45 kDa"; }
  else if (kda < 55) { recommendedPct = "12%"; migrationRange = "15–70 kDa"; }
  else if (kda < 95) { recommendedPct = "10%"; migrationRange = "25–120 kDa"; }
  else if (kda < 160) { recommendedPct = "8%"; migrationRange = "40–180 kDa"; }
  else { recommendedPct = "6% or 4–12% gradient"; bufferSystem = "Bis-Tris / Tris-Acetate"; migrationRange = "70–350 kDa"; }

  const tableData: TableData = {
    columns: ["Setting", "Recommendation"],
    rows: [
      ["Target MW", `${kda.toFixed(1)} kDa`],
      ["Gel %T", recommendedPct],
      ["Buffer system", bufferSystem],
      ["Linear range", migrationRange],
    ],
  };
  return { ok: true, recommendedPct, bufferSystem, migrationRange, tableData };
}

export interface GradientGelResult {
  lightAcrylamideMl: number;
  heavyAcrylamideMl: number;
  heavySucroseG: number;
  perChamberMl: number;
  tableData: TableData;
}

export function computeGradientGelSolutions(input: {
  lowPct: number;
  highPct: number;
  totalGradientMl: number;
  stockAcrylamidePct?: 30 | 40;
}): Result<GradientGelResult> {
  const { lowPct, highPct, totalGradientMl } = input ?? {};
  const stockPct = input?.stockAcrylamidePct ?? 30;
  if ([lowPct, highPct, totalGradientMl, stockPct].some((v) => !Number.isFinite(v)) || lowPct < 3 || highPct <= lowPct || highPct > 22 || totalGradientMl <= 0) {
    return { ok: false, error: "Require 3 <= low% < high% <= 22 and totalGradientMl > 0." };
  }
  const perChamberMl = totalGradientMl / 2;
  const lightAcrylamideMl = (perChamberMl * lowPct) / stockPct;
  const heavyAcrylamideMl = (perChamberMl * highPct) / stockPct;
  const heavySucroseG = perChamberMl * 0.15;
  const tableData: TableData = {
    columns: ["Chamber Solution", "Value"],
    rows: [
      ["Volume per chamber (mL)", perChamberMl.toFixed(2)],
      [`Light (${lowPct}%) acrylamide (mL)`, lightAcrylamideMl.toFixed(2)],
      [`Heavy (${highPct}%) acrylamide (mL)`, heavyAcrylamideMl.toFixed(2)],
      ["Heavy sucrose stabilizer (g, 15% w/v)", heavySucroseG.toFixed(2)],
      ["Note", "Acrylamide/sucrose only — add Tris/SDS/APS/TEMED/water per resolving recipe"],
    ],
  };
  return { ok: true, lightAcrylamideMl, heavyAcrylamideMl, heavySucroseG, perChamberMl, tableData };
}
