// hMeDIP-seq 5hmC IP & cross-reactivity QC calculator (Roadmap D4-304).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeHmedipAbMix(input: { dnaUg: number; abUgPerUgDna?: number; abStockMgMl?: number }): Result<{ abUg: number; abUl: number; tableData: TableData }> {
  const dna = input?.dnaUg; const ratio = input?.abUgPerUgDna ?? 1.5; const stk = input?.abStockMgMl ?? 1;
  if (![dna, ratio, stk].every(Number.isFinite) || dna <= 0 || ratio <= 0 || stk <= 0) return { ok: false, error: "All inputs must be > 0." };
  const abUg = dna * ratio; const abUl = abUg / stk;
  return finiteOk({ ok: true, abUg, abUl, tableData: { columns: ["hMeDIP-seq 5hmC Ab", "Value"], rows: [["Antibody Mass", `${abUg.toFixed(1)} µg`], ["Stock Volume", `${abUl.toFixed(1)} µL`]] } });
}

export function computeHmedipCrossReactivity(input: { hmcRecoveryPct: number; mcRecoveryPct: number }): Result<{ specificityRatio: number; tableData: TableData }> {
  const h = input?.hmcRecoveryPct; const m = input?.mcRecoveryPct;
  if (![h, m].every(Number.isFinite) || h < 0 || m <= 0) return { ok: false, error: "Require hmcRecoveryPct >= 0 and mcRecoveryPct > 0." };
  const specificityRatio = h / m;
  return finiteOk({ ok: true, specificityRatio, tableData: { columns: ["hMeDIP-seq Specificity", "Value"], rows: [["5hmC / 5mC Ratio", `${specificityRatio.toFixed(1)}×`]] } });
}

export function computeHmedipShearDilution(input: { dnaUg: number; stockNgUl: number; targetVolUl?: number }): Result<{ dnaUl: number; bufferUl: number; tableData: TableData }> {
  const ug = input?.dnaUg; const stk = input?.stockNgUl; const tgt = input?.targetVolUl ?? 130;
  if (![ug, stk, tgt].every(Number.isFinite) || ug <= 0 || stk <= 0 || tgt <= 0) return { ok: false, error: "DNA mass, stock conc, and target volume must be > 0." };
  const dnaUl = (ug * 1000) / stk;
  if (dnaUl > tgt) return { ok: false, error: "DNA stock volume exceeds target shearing volume." };
  const bufferUl = tgt - dnaUl;
  return finiteOk({ ok: true, dnaUl, bufferUl, tableData: { columns: ["hMeDIP-seq Shearing", "Volume"], rows: [["DNA Stock", `${dnaUl.toFixed(1)} µL`], ["TE Buffer", `${bufferUl.toFixed(1)} µL`]] } });
}
