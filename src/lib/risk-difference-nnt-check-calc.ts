// Batch 219: Absolute risk reduction and number needed to treat from control/treatment event rates, plus NNT from an ARR.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const rateOk = (x: number) => Number.isFinite(x) && x >= 0 && x <= 100;
export function computeRdnRd(input: { controlPct?: number; treatmentPct?: number }): Result<{ arrPct: number; nnt: number; tableData: TableData }> {
  const controlPct = input?.controlPct ?? 20, treatmentPct = input?.treatmentPct ?? 10;
  if (!rateOk(controlPct) || !rateOk(treatmentPct) || controlPct <= treatmentPct)
    return { ok: false, error: "Require rates in [0, 100] with control > treatment for a finite positive NNT." };
  const arrPct = controlPct - treatmentPct;
  const nnt = 100 / arrPct;
  return finiteOk({ ok: true, arrPct, nnt, tableData: { columns: ["Risk Difference & NNT", "Value"], rows: [["ARR (pp)", arrPct.toFixed(2)], ["NNT", nnt.toFixed(2)]] } });
}
export function computeRdnNnt(input: { arrPct?: number }): Result<{ nnt: number; eventsPer1000: number; tableData: TableData }> {
  const arrPct = input?.arrPct ?? 10;
  if (!Number.isFinite(arrPct) || arrPct <= 0 || arrPct > 100)
    return { ok: false, error: "Require arrPct in (0, 100]." };
  const nnt = 100 / arrPct;
  const eventsPer1000 = arrPct * 10;
  return finiteOk({ ok: true, nnt, eventsPer1000, tableData: { columns: ["NNT from ARR", "Value"], rows: [["NNT", nnt.toFixed(2)], ["Events prevented per 1000", eventsPer1000.toFixed(1)]] } });
}
