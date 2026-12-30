// Bru-seq nascent RNA pulse labeling calculator (Roadmap D4-298).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBruPulseMix(input: { cultureMl: number; targetMm?: number; stockMm?: number }): Result<{ volumeUl: number; tableData: TableData }> {
  const ml = input?.cultureMl; const tgt = input?.targetMm ?? 2; const stk = input?.stockMm ?? 100;
  if (![ml, tgt, stk].every(Number.isFinite) || ml <= 0 || tgt <= 0 || stk <= 0 || tgt >= stk) return { ok: false, error: "Volume and concentrations must be > 0 and target (mM) below stock (mM)." };
  const volumeUl = (ml * tgt * 1000) / stk;
  return finiteOk({ ok: true, volumeUl, tableData: { columns: ["Bru-seq Pulse Mix", "Value"], rows: [["BrU Stock Volume", `${volumeUl.toFixed(1)} µL`], ["Target", `${tgt.toFixed(1)} mM in ${ml.toFixed(1)} mL`]] } });
}

export function computeBruBeadCapture(input: { rnaUg: number; ulBeadsPerUg?: number; stockRnaNgUl?: number }): Result<{ beadUl: number; rnaUl: number; tableData: TableData }> {
  const rna = input?.rnaUg; const bpu = input?.ulBeadsPerUg ?? 10; const stk = input?.stockRnaNgUl ?? 250;
  if (![rna, bpu, stk].every(Number.isFinite) || rna <= 0 || bpu <= 0 || stk <= 0) return { ok: false, error: "All capture inputs must be > 0." };
  const beadUl = rna * bpu;
  const rnaUl = (rna * 1000) / stk;
  return finiteOk({ ok: true, beadUl, rnaUl, tableData: { columns: ["Bru-seq Bead Capture", "Volume"], rows: [["Anti-BrdU Beads", `${beadUl.toFixed(1)} µL`], ["Input RNA", `${rnaUl.toFixed(1)} µL (${rna.toFixed(1)} µg)`]] } });
}

export function computeBruElongationIndex(input: { waveFrontKb: number; chaseMin: number; baselineKb?: number }): Result<{ rateKbMin: number; tableData: TableData }> {
  const wf = input?.waveFrontKb; const min = input?.chaseMin; const base = input?.baselineKb ?? 0;
  if (![wf, min, base].every(Number.isFinite) || min <= 0 || base < 0 || wf <= base) return { ok: false, error: "Require chaseMin > 0, baselineKb >= 0, waveFrontKb > baselineKb." };
  const rateKbMin = (wf - base) / min;
  return finiteOk({ ok: true, rateKbMin, tableData: { columns: ["Bru-seq Elongation", "Value"], rows: [["Elongation Rate", `${rateKbMin.toFixed(2)} kb/min`], ["Distance", `${(wf - base).toFixed(1)} kb in ${min.toFixed(0)} min`]] } });
}
