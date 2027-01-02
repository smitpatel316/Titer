// Break-seq agarose-plug DSB end-labeling mix, plug DIN integrity QC, and peak-overlap % QC (Roadmap D4-412).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeBrkPlugMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; biotinUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const biotinUl = f * 5;
  const totalUl = f * 150;
  return finiteOk({ ok: true, totalUl, biotinUl, tableData: { columns: ["Break-seq In-Gel Mix", "Volume (µL)"], rows: [["Biotin-14-dATP / dNTP Mix", biotinUl.toFixed(1)], ["T4 DNA Pol + T4 PNK + Klenow", (f * 10).toFixed(1)], ["10× Repair Buffer + Plug Equilibration", (f * 135).toFixed(1)], ["Total In-Gel Labeling Mix", totalUl.toFixed(1)]] } });
}

export function computeBrkDinQc(input: { dinScore?: number }): Result<{ dinScore: number; status: string; tableData: TableData }> {
  const din = input?.dinScore ?? 8.4;
  if (!Number.isFinite(din) || din < 1 || din > 10) return { ok: false, error: "DIN score must be finite in [1, 10]." };
  const status = din >= 7.5 ? "PASS (>= 7.5 intact high-MW agarose-plug DNA)" : "LOW (< 7.5 — mechanical shearing introduces false DSBs)";
  return finiteOk({ ok: true, dinScore: din, status, tableData: { columns: ["Break-seq DNA Integrity QC", "Value"], rows: [["TapeStation DIN", String(din)], ["Status", status]] } });
}

export function computeBrkOvlpQc(input: { overlapPct?: number }): Result<{ overlapPct: number; status: string; tableData: TableData }> {
  const pct = input?.overlapPct ?? 72;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Peak overlap % must be finite in [0, 100]." };
  const status = pct >= 60 ? "PASS (>= 60% consensus DSB peak overlap across replicates)" : "LOW (< 60% — check plug lysis & streptavidin wash stringency)";
  return finiteOk({ ok: true, overlapPct: pct, status, tableData: { columns: ["Break-seq Overlap QC", "Value"], rows: [["Replicate break-peak overlap (%)", `${String(pct)}%`], ["Status", status]] } });
}
