// Batch 218: conductivity/TDS/resistivity conversion and ultrapure gate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computeConTds(input: { conductivityUsCm?: number; tdsFactor?: number }): Result<{ tdsPpm: number; resistivityMohmCm: number; tableData: TableData }> {
  const cond = input?.conductivityUsCm ?? 2, factor = input?.tdsFactor ?? 0.5;
  if (!pos(cond) || !pos(factor) || factor > 10)
    return { ok: false, error: "Require conductivityUsCm > 0 and tdsFactor in (0, 10]." };
  const tdsPpm = cond * factor;
  const resistivityMohmCm = 1 / cond;
  return finiteOk({ ok: true, tdsPpm, resistivityMohmCm, tableData: { columns: ["Conductivity / TDS", "Value"], rows: [["TDS (ppm)", tdsPpm.toFixed(2)], ["Resistivity (Mohm-cm)", resistivityMohmCm.toFixed(3)]] } });
}

export function computeConUltrapureGate(input: { resistivityMohmCm?: number; tocPpb?: number }): Result<{ resistivityMohmCm: number; status: string; tableData: TableData }> {
  const res = input?.resistivityMohmCm ?? 18.2, toc = input?.tocPpb ?? 5;
  if (!pos(res) || res > 100 || !Number.isFinite(toc) || toc < 0 || toc > 1e9)
    return { ok: false, error: "Require resistivityMohmCm in (0, 100] and tocPpb >= 0." };
  const status = res >= 18 && toc <= 10 ? "PASS (resistivity >= 18 Mohm-cm and TOC <= 10 ppb)" : "CHECK (below ultrapure resistivity/TOC gate)";
  return finiteOk({ ok: true, resistivityMohmCm: res, status, tableData: { columns: ["Ultrapure Water Gate", "Value"], rows: [["Resistivity (Mohm-cm)", res.toFixed(2)], ["TOC (ppb)", String(toc)], ["Status", status]] } });
}
