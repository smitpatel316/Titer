// iCLIP-seq UV crosslink, L3 linker ligation & circularization QC (Roadmap D4-320).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeIclipUv254(input: { targetMjCm2?: number; irradianceMwCm2?: number }): Result<{ exposureSec: number; tableData: TableData }> {
  const dose = input?.targetMjCm2 ?? 150;
  const irr = input?.irradianceMwCm2 ?? 5;
  if (![dose, irr].every(Number.isFinite) || dose <= 0 || irr <= 0) return { ok: false, error: "UV dose and irradiance must be finite and > 0." };
  const exposureSec = dose / irr;
  return finiteOk({ ok: true, exposureSec, tableData: { columns: ["iCLIP 254 nm UV", "Value"], rows: [["Target Dose", `${dose} mJ/cm²`], ["Exposure Time", `${exposureSec.toFixed(1)} s`]] } });
}

export function computeIclipL3Ligation(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; rxnFactor: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const rxnFactor = n * ov;
  const totalUl = rxnFactor * 20;
  return finiteOk({ ok: true, totalUl, rxnFactor, tableData: { columns: ["iCLIP L3 Ligation Mix", "Volume (µL)"], rows: [["10× T4 RNA Ligase Buffer", (rxnFactor * 2).toFixed(1)], ["PEG 400 (50%)", (rxnFactor * 4).toFixed(1)], ["L3 Linker (20 µM)", (rxnFactor * 1.5).toFixed(1)], ["T4 RNA Ligase I + Water", (rxnFactor * 12.5).toFixed(1)], ["Total Master Mix", totalUl.toFixed(1)]] } });
}

export function computeIclipCircQc(input: { uniqueReads?: number; totalReads?: number }): Result<{ uniquePct: number; dupRatePct: number; status: string; tableData: TableData }> {
  const u = input?.uniqueReads ?? 420000;
  const tot = input?.totalReads ?? 1000000;
  if (![u, tot].every(Number.isFinite) || u < 0 || tot <= 0 || u > tot) {
    return { ok: false, error: "Require 0 <= uniqueReads <= totalReads and totalReads > 0." };
  }
  const uniquePct = (u / tot) * 100;
  const dupRatePct = 100 - uniquePct;
  const status = uniquePct >= 30 ? "PASS (>=30% unique)" : "LOW complexity";
  return finiteOk({ ok: true, uniquePct, dupRatePct, status, tableData: { columns: ["iCLIP cDNA QC", "Value"], rows: [["Unique %", `${uniquePct.toFixed(1)}%`], ["Duplication %", `${dupRatePct.toFixed(1)}%`], ["Status", status]] } });
}
