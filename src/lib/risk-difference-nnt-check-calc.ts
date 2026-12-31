// Batch 219: Absolute risk reduction and number needed to treat from control/treatment event rates, plus NNT from an ARR.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

const rateOk = (x: number) => Number.isFinite(x) && x >= 0 && x <= 100;
export function computeRdnRd(input: { controlPct?: number; treatmentPct?: number }): Result<{ arrPct: number; nnt: number | null; nntRoundedUp: number | null; direction: string; tableData: TableData }> {
  const controlPct = input?.controlPct ?? 20, treatmentPct = input?.treatmentPct ?? 10;
  if (!rateOk(controlPct) || !rateOk(treatmentPct))
    return { ok: false, error: "Require rates in [0, 100]." };
  const arrPct = controlPct - treatmentPct;
  // Harm (treatment worse) is an NNH, equal rates have no finite
  // NNT/NNH; neither is an input error. NNT/NNH are conventionally
  // rounded UP to a whole person alongside the exact value.
  const direction = arrPct > 0 ? "benefit (NNT)" : arrPct < 0 ? "harm (NNH)" : "no difference";
  const nntRaw = arrPct === 0 ? null : 100 / Math.abs(arrPct);
  const nnt = nntRaw !== null && Number.isFinite(nntRaw) ? nntRaw : null;
  // Precision-aware ceiling: 20-19.8 gives nnt=500.00000000000176
  // from subtraction error; that is 500 people, not 501 (CR #1031).
  const nntRoundedUp = nnt === null ? null : Math.ceil(nnt - 1e-9 * Math.max(1, nnt));
  const label = arrPct < 0 ? "NNH" : "NNT";
  return finiteOk({ ok: true, arrPct, nnt, nntRoundedUp, direction, tableData: { columns: ["Risk Difference & NNT", "Value"], rows: [["ARR (pp)", String(Number(arrPct.toPrecision(6)))], ["Direction", direction], [label, nnt === null ? (arrPct === 0 ? "no finite value (equal rates)" : ">1.79e308") : String(Number(nnt.toPrecision(6)))], [`${label} rounded up (whole people)`, nntRoundedUp === null ? (arrPct === 0 ? "no finite value (equal rates)" : ">1.79e308") : String(nntRoundedUp)]] } });
}
export function computeRdnNnt(input: { arrPct?: number }): Result<{ nnt: number; eventsPer1000: number; tableData: TableData }> {
  const arrPct = input?.arrPct ?? 10;
  if (!Number.isFinite(arrPct) || arrPct <= 0 || arrPct > 100)
    return { ok: false, error: "Require arrPct in (0, 100]." };
  const nnt = 100 / arrPct;
  const eventsPer1000 = arrPct * 10;
  return finiteOk({ ok: true, nnt, eventsPer1000, tableData: { columns: ["NNT from ARR", "Value"], rows: [["NNT", String(Number(nnt.toPrecision(6)))], ["NNT rounded up (whole people)", String(Math.ceil(nnt - 1e-9 * Math.max(1, nnt)))], ["Events prevented per 1000", String(Number(eventsPer1000.toPrecision(6)))]] } });
}
