// Batch 227: Absorbed dose from administered dose and bioavailability percent, plus bioavailability percent from absorbed and administered dose.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));
// Bounded percent strictly below 100 must not display as exactly
// the cap at 6 sig figs; keep enough digits (sweep205).
const fmtBounded = (x: number): string => String(Number(x.toPrecision(15)));

export function computeBioAbsorbed(input: { administeredDoseMg?: number, bioavailabilityPercent?: number }): Result<{ absorbedDoseMg: number; tableData: TableData }> {
  const administeredDoseMg = input?.administeredDoseMg ?? 200, bioavailabilityPercent = input?.bioavailabilityPercent ?? 75;
  if (!(administeredDoseMg >= 0 && administeredDoseMg <= 1000000000 && bioavailabilityPercent >= 0 && bioavailabilityPercent <= 100))
    return { ok: false, error: "Require administered dose in [0, 1000000000] mg and bioavailability in [0, 100]%." };
  const absorbedDoseMg = administeredDoseMg * bioavailabilityPercent / 100;
  return finiteOk({ ok: true, absorbedDoseMg, tableData: { columns: ["Bioavailability Absorbed Dose", "Value"], rows: [["Absorbed dose (mg)", fmt(absorbedDoseMg)]] } });
}
export function computeBioPercent(input: { absorbedDoseMg?: number, administeredDoseMg?: number }): Result<{ bioavailabilityPercent: number; tableData: TableData }> {
  const absorbedDoseMg = input?.absorbedDoseMg ?? 150, administeredDoseMg = input?.administeredDoseMg ?? 200;
  if (!(absorbedDoseMg >= 0 && absorbedDoseMg <= 1000000000 && administeredDoseMg > 0 && administeredDoseMg <= 1000000000 && absorbedDoseMg <= administeredDoseMg))
    return { ok: false, error: "Require absorbed dose in [0, 1000000000] mg, administered dose in (0, 1000000000] mg, and absorbed dose no greater than administered dose." };
  const bioavailabilityPercent = 100 * absorbedDoseMg / administeredDoseMg;
  return finiteOk({ ok: true, bioavailabilityPercent, tableData: { columns: ["Bioavailability Absorbed Dose", "Value"], rows: [["Bioavailability (%)", fmtBounded(bioavailabilityPercent)]] } });
}
