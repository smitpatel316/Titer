// DMS-MaPseq probing mix, A/C mutation rate % QC, and G/U background rate QC (Roadmap D4-386).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeDmsProbeMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; dmsUl: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10000 || !Number.isFinite(ov) || ov < 1 || ov > 10) {
    return { ok: false, error: "Require integer nSamples 1-10000 and overage 1-10." };
  }
  const f = n * ov;
  const dmsUl = f * 2;
  const totalUl = f * 100;
  return finiteOk({ ok: true, totalUl, dmsUl, tableData: { columns: ["DMS-MaPseq Probing Mix", "Volume (µL)"], rows: [["DMS (2% v/v final in EtOH)", dmsUl.toFixed(1)], ["300 mM Cacodylate / MgCl2 Buffer", (f * 98).toFixed(1)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeDmsAcQc(input: { acMutPct?: number }): Result<{ acMutPct: number; status: string; tableData: TableData }> {
  const ac = input?.acMutPct ?? 2.4;
  if (!Number.isFinite(ac) || ac < 0 || ac > 100) return { ok: false, error: "A/C mutation % must be finite in [0, 100]." };
  const status = ac >= 1 && ac <= 5 ? "PASS (1-5% single-hit A/C mutation window)" : ac < 1 ? "LOW (< 1% — under-modified RNA)" : "HIGH (> 5% — multi-hit over-modification)";
  return finiteOk({ ok: true, acMutPct: ac, status, tableData: { columns: ["DMS-MaPseq A/C Rate QC", "Value"], rows: [["A/C mutation %", `${ac.toFixed(2)}%`], ["Status", status]] } });
}

export function computeDmsGuQc(input: { guBgPct?: number }): Result<{ guBgPct: number; status: string; tableData: TableData }> {
  const gu = input?.guBgPct ?? 0.15;
  if (!Number.isFinite(gu) || gu < 0 || gu > 20) return { ok: false, error: "G/U background % must be finite in [0, 20]." };
  const status = gu <= 0.5 ? "PASS (<= 0.5% G/U background rate)" : "HIGH (> 0.5% — check TGIRT-III fidelity / quench)";
  return finiteOk({ ok: true, guBgPct: gu, status, tableData: { columns: ["DMS-MaPseq G/U Background QC", "Value"], rows: [["G/U background %", `${gu.toFixed(3)}%`], ["Status", status]] } });
}
