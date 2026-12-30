// RRBS MspI digest, size-selection & bisulfite QC calculator (Roadmap D4-310).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeRrbsMspiDigest(input: { dnaNg: number; unitsPerUg?: number; stockUul?: number }): Result<{ unitsNeeded: number; enzymeUl: number; tableData: TableData }> {
  const ng = input?.dnaNg; const upg = input?.unitsPerUg ?? 20; const stk = input?.stockUul ?? 20;
  if (![ng, upg, stk].every(Number.isFinite) || ng <= 0 || upg <= 0 || stk <= 0) return { ok: false, error: "DNA ng, units/µg, and stock U/µL must be > 0." };
  const unitsNeeded = (ng / 1000) * upg;
  const enzymeUl = unitsNeeded / stk;
  return finiteOk({ ok: true, unitsNeeded, enzymeUl, tableData: { columns: ["RRBS MspI Digest", "Value"], rows: [["MspI Units", `${unitsNeeded.toFixed(2)} U`], ["Enzyme Volume", `${enzymeUl.toFixed(2)} µL`]] } });
}

export function computeRrbsSizeWindow(input: { lowerBp?: number; upperBp?: number; adapterBp?: number }): Result<{ minLibBp: number; maxLibBp: number; tableData: TableData }> {
  const lo = input?.lowerBp ?? 150; const hi = input?.upperBp ?? 400; const ad = input?.adapterBp ?? 120;
  if (![lo, hi, ad].every(Number.isFinite) || lo <= 0 || hi <= lo || ad < 0) return { ok: false, error: "Require 0 < lowerBp < upperBp and adapterBp >= 0." };
  const minLibBp = lo + ad; const maxLibBp = hi + ad;
  return finiteOk({ ok: true, minLibBp, maxLibBp, tableData: { columns: ["RRBS Size Window", "Range"], rows: [["Insert Window", `${lo}-${hi} bp`], ["Library w/ Adapters", `${minLibBp}-${maxLibBp} bp`]] } });
}

export function computeRrbsBsQc(input: { unmethConvertedPct: number }): Result<{ pass: boolean; unmethConvertedPct: number; tableData: TableData }> {
  const p = input?.unmethConvertedPct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "Conversion % must be within [0, 100]." };
  const pass = p >= 99;
  return finiteOk({ ok: true, pass, unmethConvertedPct: p, tableData: { columns: ["RRBS Bisulfite QC", "Value"], rows: [["Unmeth Converted", `${p.toFixed(2)}% (${pass ? "PASS >=99%" : "FAIL <99%"})`]] } });
}
