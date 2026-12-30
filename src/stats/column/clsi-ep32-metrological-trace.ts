// CLSI EP32 / ISO 17511 metrological traceability uncertainty propagation (Roadmap S2-314).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp32Result {
  uCombinedPct: number;
  uExpandedPct: number;
  shareCalPct: number;
  shareBiasPct: number;
  shareRwPct: number;
  pass: boolean;
  tableData: TableData;
}

export function computeClsiEp32MetrologicalTrace(input: {
  uCalPct: number;
  uBiasPct: number;
  uRwPct: number;
  kFactor?: number;
  maxAllowableUPct?: number;
}): Result<ClsiEp32Result> {
  const uCalPct = input?.uCalPct;
  const uBiasPct = input?.uBiasPct;
  const uRwPct = input?.uRwPct;
  const kFactor = input?.kFactor ?? 2;
  const maxAllowableUPct = input?.maxAllowableUPct ?? 5;

  if ([uCalPct, uBiasPct, uRwPct].some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Uncertainty components (uCal, uBias, uRw) must be finite and >= 0." };
  }
  if (!Number.isFinite(kFactor) || kFactor <= 0 || !Number.isFinite(maxAllowableUPct) || maxAllowableUPct <= 0) {
    return { ok: false, error: "Coverage factor k and max allowable U% must be > 0." };
  }
  // Sweep195: scale by the largest component so squares neither overflow
  // (u ~ 1e200) nor underflow to a false "all zero" (u ~ 1e-200).
  const uMax = Math.max(uCalPct, uBiasPct, uRwPct);
  if (uMax <= 0) {
    return { ok: false, error: "At least one uncertainty component must be > 0." };
  }
  const a = uCalPct / uMax;
  const b = uBiasPct / uMax;
  const c = uRwPct / uMax;
  const sumSq = a * a + b * b + c * c;
  const uCombinedPct = uMax * Math.sqrt(sumSq);
  const uExpandedPct = kFactor * uCombinedPct;
  const shareCalPct = ((a * a) / sumSq) * 100;
  const shareBiasPct = ((b * b) / sumSq) * 100;
  const shareRwPct = ((c * c) / sumSq) * 100;
  const pass = uExpandedPct <= maxAllowableUPct;

  const tableData: TableData = {
    columns: ["CLSI EP32 Uncertainty Chain", "Value", "Share / Verdict"],
    rows: [
      ["u_cal / u_bias / u_rw", `${uCalPct.toFixed(2)}% / ${uBiasPct.toFixed(2)}% / ${uRwPct.toFixed(2)}%`, `${shareCalPct.toFixed(0)}% / ${shareBiasPct.toFixed(0)}% / ${shareRwPct.toFixed(0)}%`],
      ["Combined u_c", `${uCombinedPct.toFixed(3)}%`, `k = ${kFactor}`],
      ["Expanded U (k·u_c)", `${uExpandedPct.toFixed(3)}%`, pass ? `PASS (≤${maxAllowableUPct}%)` : `EXCEEDS (>${maxAllowableUPct}%)`],
    ],
  };

  return finiteOk({ ok: true, uCombinedPct, uExpandedPct, shareCalPct, shareBiasPct, shareRwPct, pass, tableData });
}
