// Pfizer CNS MPO Score, Brain Kp,uu & Efflux Ratio Risk (Roadmap D4-207).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function rampDown(x: number, lo: number, hi: number): number {
  if (x <= lo) return 1;
  if (x >= hi) return 0;
  return (hi - x) / (hi - lo);
}

function tpsaDesirability(tpsa: number): number {
  if (tpsa <= 20 || tpsa >= 120) return 0;
  if (tpsa > 40 && tpsa <= 90) return 1;
  if (tpsa <= 40) return (tpsa - 20) / 20;
  return (120 - tpsa) / 30;
}

export interface CnsMpoResult {
  score: number;
  band: string;
  parts: [number, number, number, number, number, number];
  tableData: TableData;
}

export function computePfizerCnsMpo(input: {
  clogP: number;
  clogD: number;
  mw: number;
  tpsa: number;
  hbd: number;
  pKa: number;
}): Result<CnsMpoResult> {
  const { clogP, clogD, mw, tpsa, hbd, pKa } = input ?? {};
  if ([clogP, clogD, mw, tpsa, hbd, pKa].some((v) => !Number.isFinite(v)) || mw <= 0 || tpsa < 0 || hbd < 0) {
    return { ok: false, error: "Require finite properties with MW > 0, TPSA >= 0, HBD >= 0." };
  }
  const pClogP = rampDown(clogP, 3, 5);
  const pClogD = rampDown(clogD, 2, 4);
  const pMw = rampDown(mw, 360, 500);
  const pTpsa = tpsaDesirability(tpsa);
  const pHbd = rampDown(hbd, 0.5, 3.5);
  const pPka = rampDown(pKa, 8, 10);
  const score = pClogP + pClogD + pMw + pTpsa + pHbd + pPka;
  const band = score >= 4 ? "HIGH (CNS-favorable)" : score >= 3 ? "MODERATE" : "LOW";
  const tableData: TableData = {
    columns: ["CNS MPO Component", "Score (0–1)"],
    rows: [
      [`cLogP (${clogP})`, pClogP.toFixed(2)],
      [`cLogD (${clogD})`, pClogD.toFixed(2)],
      [`MW (${mw})`, pMw.toFixed(2)],
      [`TPSA (${tpsa})`, pTpsa.toFixed(2)],
      [`HBD (${hbd})`, pHbd.toFixed(2)],
      [`Basic pKa (${pKa})`, pPka.toFixed(2)],
      ["Total CNS MPO (0–6)", `${score.toFixed(2)} (${band})`],
    ],
  };
  return finiteOk({ ok: true, score, band, parts: [pClogP, pClogD, pMw, pTpsa, pHbd, pPka], tableData });
}

export interface BrainKpuuResult {
  kpTotal: number;
  kpuuBrain: number;
  tableData: TableData;
}

export function computeBrainKpuuUnbound(input: {
  cBrain: number;
  cPlasma: number;
  fuBrain: number;
  fuPlasma: number;
}): Result<BrainKpuuResult> {
  const { cBrain, cPlasma, fuBrain, fuPlasma } = input ?? {};
  if ([cBrain, cPlasma, fuBrain, fuPlasma].some((v) => !Number.isFinite(v) || v <= 0) || fuBrain > 1 || fuPlasma > 1) {
    return { ok: false, error: "Require positive concentrations and unbound fractions in (0, 1]." };
  }
  const kpTotal = cBrain / cPlasma;
  const kpuuBrain = kpTotal * (fuBrain / fuPlasma);
  if (!Number.isFinite(kpTotal) || !Number.isFinite(kpuuBrain)) {
    return { ok: false, error: "Brain Kp,uu overflowed to a non-finite value; rescale the concentrations." };
  }
  const tableData: TableData = {
    columns: ["Brain Penetration (Kp,uu)", "Value"],
    rows: [
      ["Total Kp (brain/plasma)", kpTotal.toFixed(3)],
      ["Unbound Kp,uu,brain", kpuuBrain.toFixed(3)],
      ["Interpretation", kpuuBrain >= 0.3 ? "GOOD CNS ACCESS" : "LIMITED / EFFLUXED"],
    ],
  };
  return finiteOk({ ok: true, kpTotal, kpuuBrain, tableData });
}

export interface BbbEffluxResult {
  effluxRatio: number;
  riskBand: string;
  tableData: TableData;
}

export function computeBbbEffluxErRisk(input: { pappBToA: number; pappAToB: number }): Result<BbbEffluxResult> {
  const { pappBToA, pappAToB } = input ?? {};
  if (!Number.isFinite(pappBToA) || !Number.isFinite(pappAToB) || pappBToA < 0 || pappAToB <= 0) {
    return { ok: false, error: "Require Papp(B->A) >= 0 and Papp(A->B) > 0." };
  }
  const effluxRatio = pappBToA / pappAToB;
  if (!Number.isFinite(effluxRatio)) return { ok: false, error: "Efflux ratio overflowed to a non-finite value; rescale the Papp values." };
  const riskBand = effluxRatio < 2 ? "LOW" : effluxRatio <= 3 ? "MODERATE" : "HIGH (P-gp/BCRP likely)";
  const tableData: TableData = {
    columns: ["BBB Efflux Check", "Value"],
    rows: [
      ["Efflux Ratio (B→A / A→B)", effluxRatio.toFixed(2)],
      ["Efflux Risk Band", riskBand],
    ],
  };
  return finiteOk({ ok: true, effluxRatio, riskBand, tableData });
}
