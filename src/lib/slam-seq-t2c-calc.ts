// SLAM-seq metabolic RNA labeling & T>C kinetics calculator (Roadmap D4-296).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeSlam4suMix(input: { cultureMl: number; targetUm?: number; stockMm?: number }): Result<{ volumeUl: number; tableData: TableData }> {
  const ml = input?.cultureMl; const tgt = input?.targetUm ?? 100; const stk = input?.stockMm ?? 100;
  if (![ml, tgt, stk].every(Number.isFinite) || ml <= 0 || tgt <= 0 || stk <= 0 || tgt >= stk * 1000) return { ok: false, error: "Volume and concentrations must be > 0 and target (uM) below stock (mM x 1000)." };
  const volumeUl = (ml * tgt) / stk;
  return finiteOk({ ok: true, volumeUl, tableData: { columns: ["SLAM-seq 4sU Mix", "Value"], rows: [["4sU Stock Volume", `${volumeUl.toFixed(1)} µL`], ["Target", `${tgt.toFixed(0)} µM in ${ml.toFixed(1)} mL`]] } });
}

export function computeSlamIaaAlkylation(input: { rxnVolumeUl?: number; rnaUg?: number; iaaStockMm?: number; targetIaaMm?: number }): Result<{ iaaUl: number; dmsoUl: number; bufferWaterUl: number; tableData: TableData }> {
  const rxn = input?.rxnVolumeUl ?? 50; const rna = input?.rnaUg ?? 5; const stk = input?.iaaStockMm ?? 100; const tgt = input?.targetIaaMm ?? 10;
  if (![rxn, rna, stk, tgt].every(Number.isFinite) || rxn <= 0 || rna <= 0 || stk <= 0 || tgt <= 0) return { ok: false, error: "All alkylation parameters must be > 0." };
  const iaaUl = (rxn * tgt) / stk;
  const dmsoUl = rxn * 0.5;
  if (iaaUl + dmsoUl >= rxn) return { ok: false, error: "IAA + 50% DMSO exceeds total reaction volume." };
  const bufferWaterUl = rxn - iaaUl - dmsoUl;
  return finiteOk({ ok: true, iaaUl, dmsoUl, bufferWaterUl, tableData: { columns: ["SLAM-seq IAA Alkylation", "Volume"], rows: [["IAA Stock", `${iaaUl.toFixed(1)} µL`], ["DMSO (50% v/v)", `${dmsoUl.toFixed(1)} µL`], ["RNA + NaPO4/H2O", `${bufferWaterUl.toFixed(1)} µL (${rna.toFixed(1)} µg RNA)`]] } });
}

export function computeSlamT2cHalflife(input: { t2cStartPct: number; t2cEndPct: number; chaseHr: number }): Result<{ kDecayPerHr: number; halfLifeHr: number; tableData: TableData }> {
  const { t2cStartPct, t2cEndPct, chaseHr } = input ?? {};
  if (![t2cStartPct, t2cEndPct, chaseHr].every(Number.isFinite) || chaseHr <= 0 || t2cStartPct <= 0 || t2cStartPct > 100 || t2cEndPct <= 0 || t2cEndPct >= t2cStartPct) {
    return { ok: false, error: "Require 0 < t2cEndPct < t2cStartPct <= 100 and chaseHr > 0." };
  }
  const kDecayPerHr = Math.log(t2cStartPct / t2cEndPct) / chaseHr;
  const halfLifeHr = Math.LN2 / kDecayPerHr;
  return finiteOk({ ok: true, kDecayPerHr, halfLifeHr, tableData: { columns: ["SLAM-seq T>C Decay", "Value"], rows: [["Decay Rate k", `${kDecayPerHr.toFixed(3)} hr⁻¹`], ["RNA Half-Life t½", `${halfLifeHr.toFixed(2)} hr`]] } });
}
