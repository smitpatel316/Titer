// Batch 218: gravimetric pipette accuracy QC and set-volume correction.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computePipAccuracy(input: { nominalUl?: number; meanUl?: number; sdUl?: number; tolerancePct?: number }): Result<{ errorPct: number; cvPct: number; status: string; tableData: TableData }> {
  const nominal = input?.nominalUl ?? 100, mean = input?.meanUl ?? 99.2, sd = input?.sdUl ?? 0.4, tol = input?.tolerancePct ?? 1;
  if (!pos(nominal) || !pos(mean) || !Number.isFinite(sd) || sd < 0 || sd > 1e12 || !pos(tol) || tol > 100)
    return { ok: false, error: "Require nominalUl, meanUl > 0, sdUl >= 0, tolerancePct in (0, 100]." };
  const errorPct = ((mean - nominal) / nominal) * 100;
  const cvPct = (sd / mean) * 100;
  const status = Math.abs(errorPct) <= tol && cvPct <= tol ? `PASS (|error| and CV <= ${tol}%)` : `CHECK (|error| or CV > ${tol}%)`;
  return finiteOk({ ok: true, errorPct, cvPct, status, tableData: { columns: ["Pipette Accuracy QC", "Value"], rows: [["Systematic error %", `${errorPct.toFixed(2)}%`], ["CV %", `${cvPct.toFixed(2)}%`], ["Status", status]] } });
}

export function computePipCorrection(input: { nominalUl?: number; meanUl?: number }): Result<{ correctionFactor: number; setUl: number; tableData: TableData }> {
  const nominal = input?.nominalUl ?? 100, mean = input?.meanUl ?? 99.2;
  if (!pos(nominal) || !pos(mean)) return { ok: false, error: "Require nominalUl and meanUl > 0." };
  const correctionFactor = nominal / mean;
  const setUl = nominal * correctionFactor;
  return finiteOk({ ok: true, correctionFactor, setUl, tableData: { columns: ["Pipette Correction", "Value"], rows: [["Correction factor", correctionFactor.toFixed(4)], ["Set volume (uL)", setUl.toFixed(2)]] } });
}
