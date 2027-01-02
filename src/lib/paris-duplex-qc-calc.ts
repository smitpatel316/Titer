// PARIS AMT psoralen RNA crosslinking mix, 2D-gel recovery %, and gapped chimeric read % QC (Roadmap D4-388).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeParAmtMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; amtUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const amtUl = f * 50;
  const totalUl = f * 200;
  return finiteOk({ ok: true, totalUl, amtUl, tableData: { columns: ["PARIS AMT Crosslinking Mix", "Volume (µL)"], rows: [["AMT Psoralen (0.5 mg/mL stock)", amtUl.toFixed(1)], ["1× PBS + Digitonin Permeabilization", (f * 150).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeParGelQc(input: { recoveredNg?: number; inputNg?: number }): Result<{ recoveryPct: number; status: string; tableData: TableData }> {
  const rec = input?.recoveredNg ?? 5;
  const inp = input?.inputNg ?? 100;
  if (![rec, inp].every(Number.isFinite) || rec < 0 || inp <= 0 || rec > inp) {
    return { ok: false, error: "Require 0 <= recoveredNg <= inputNg and inputNg > 0." };
  }
  const recoveryPct = (rec / inp) * 100;
  const status = recoveryPct >= 2 ? "PASS (>= 2% 2D-gel crosslinked duplex recovery)" : "LOW (< 2% — check UV 365 nm crosslinking)";
  return finiteOk({ ok: true, recoveryPct, status, tableData: { columns: ["PARIS 2D-Gel Recovery QC", "Value"], rows: [["Recovery %", `${recoveryPct.toFixed(2)}%`], ["Status", status]] } });
}

export function computeParChimQc(input: { gappedPct?: number }): Result<{ gappedPct: number; status: string; tableData: TableData }> {
  const gap = input?.gappedPct ?? 4.5;
  if (!Number.isFinite(gap) || gap < 0 || gap > 100) return { ok: false, error: "Gapped chimeric % must be finite in [0, 100]." };
  const status = gap >= 2 ? "PASS (>= 2% gapped chimeric duplex reads)" : "LOW (< 2% — check proximity ligation efficiency)";
  return finiteOk({ ok: true, gappedPct: gap, status, tableData: { columns: ["PARIS Chimeric Read QC", "Value"], rows: [["Gapped chimeric %", `${gap.toFixed(2)}%`], ["Status", status]] } });
}
