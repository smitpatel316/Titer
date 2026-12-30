// 5hmC/5mC BS vs oxBS KRuO4 oxidation mix & subtraction QC (Roadmap D4-336).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeHm5cOxbsMix(input: { nSamples?: number; overage?: number }): Result<{ totalUl: number; kruo4Ul: number; tableData: TableData }> {
  const n = input?.nSamples ?? 4;
  const ov = input?.overage ?? 1.1;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || !Number.isFinite(ov) || ov < 1) {
    return { ok: false, error: "Require integer nSamples >= 1 and overage >= 1." };
  }
  const f = n * ov;
  const kruo4Ul = f * 1;
  const totalUl = f * 25;
  return finiteOk({ ok: true, totalUl, kruo4Ul, tableData: { columns: ["oxBS KRuO4 Mix", "Volume (µL)"], rows: [["KRuO4 Oxidant", kruo4Ul.toFixed(2)], ["Denatured DNA + Water", (f * 24).toFixed(2)], ["Total Mix", totalUl.toFixed(1)]] } });
}

export function computeHm5cDiffCalc(input: { bsPct?: number; oxbsPct?: number }): Result<{ hmcPct: number; noiseFlag: boolean; status: string; tableData: TableData }> {
  const bs = input?.bsPct ?? 65;
  const ox = input?.oxbsPct ?? 45;
  if (![bs, ox].every(Number.isFinite) || bs < 0 || bs > 100 || ox < 0 || ox > 100) {
    return { ok: false, error: "BS% and oxBS% must be finite in [0, 100]." };
  }
  const hmcPct = bs - ox;
  const noiseFlag = hmcPct < 0;
  const status = noiseFlag ? "NEGATIVE (sampling noise)" : `5hmC = ${hmcPct.toFixed(2)}%`;
  return finiteOk({ ok: true, hmcPct, noiseFlag, status, tableData: { columns: ["5hmC Subtraction", "Value"], rows: [["BS - oxBS", `${hmcPct.toFixed(2)}%`], ["Flag", status]] } });
}

export function computeHm5cConvQc(input: { convPct?: number }): Result<{ convPct: number; status: string; tableData: TableData }> {
  const c = input?.convPct ?? 94;
  if (!Number.isFinite(c) || c < 0 || c > 100) return { ok: false, error: "Conversion % must be finite in [0, 100]." };
  const status = c >= 90 ? "PASS (>=90% spike-in)" : "CHECK (<90% oxidation)";
  return finiteOk({ ok: true, convPct: c, status, tableData: { columns: ["oxBS Spike-In QC", "Value"], rows: [["5fC/5hmC Conv %", `${c.toFixed(1)}%`], ["Status", status]] } });
}
