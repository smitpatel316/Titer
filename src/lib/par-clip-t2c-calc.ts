// PAR-CLIP 4sU pulse, 365 nm UV crosslink & T>C QC calculator (Roadmap D4-316).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeParclip4suPulse(input: { cultureMl: number; targetUm?: number; stockMm?: number }): Result<{ volumeUl: number; tableData: TableData }> {
  const ml = input?.cultureMl; const tgt = input?.targetUm ?? 100; const stk = input?.stockMm ?? 100;
  if (![ml, tgt, stk].every(Number.isFinite) || ml <= 0 || tgt <= 0 || stk <= 0) return { ok: false, error: "Volume and concentrations must be > 0." };
  const volumeUl = (ml * tgt) / stk;
  return finiteOk({ ok: true, volumeUl, tableData: { columns: ["PAR-CLIP 4sU Pulse", "Value"], rows: [["4sU Stock Volume", `${volumeUl.toFixed(1)} µL`]] } });
}

export function computeParclipUv365(input: { targetMjCm2?: number; intensityMwCm2?: number }): Result<{ seconds: number; tableData: TableData }> {
  const dose = input?.targetMjCm2 ?? 150; const inten = input?.intensityMwCm2 ?? 0.5;
  if (![dose, inten].every(Number.isFinite) || dose <= 0 || inten <= 0) return { ok: false, error: "Dose and intensity must be > 0." };
  const seconds = dose / inten;
  return finiteOk({ ok: true, seconds, tableData: { columns: ["PAR-CLIP UV 365 nm", "Value"], rows: [["Exposure Time", `${seconds.toFixed(0)} s (${(seconds / 60).toFixed(1)} min)`]] } });
}

export function computeParclipT2cQc(input: { t2cRatePct: number }): Result<{ pass: boolean; tableData: TableData }> {
  const p = input?.t2cRatePct;
  if (!Number.isFinite(p) || p < 0 || p > 100) return { ok: false, error: "T>C rate must be within [0, 100]." };
  const pass = p >= 70;
  return finiteOk({ ok: true, pass, tableData: { columns: ["PAR-CLIP T>C QC", "Value"], rows: [["Diagnostic T>C Share", `${p.toFixed(1)}% (${pass ? "PASS >=70%" : "FAIL <70%"})`]] } });
}
