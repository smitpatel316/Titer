// Batch 218: nearest dose band and band deviation gate.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const pos = (x: number) => Number.isFinite(x) && x > 0 && x <= 1e12;

export function computeBanNearest(input: { calculatedMg?: number; bandStepMg?: number }): Result<{ bandedMg: number; deviationPct: number; tableData: TableData }> {
  const calc = input?.calculatedMg ?? 725, step = input?.bandStepMg ?? 50;
  if (!pos(calc) || !pos(step)) return { ok: false, error: "Require calculatedMg and bandStepMg > 0." };
  const bandedMg = Math.round(calc / step) * step;
  if (bandedMg <= 0) return { ok: false, error: "Calculated dose rounds to a zero band; use a smaller band step." };
  const deviationPct = ((bandedMg - calc) / calc) * 100;
  return finiteOk({ ok: true, bandedMg, deviationPct, tableData: { columns: ["Dose Banding", "Value"], rows: [["Banded dose (mg)", String(Number(bandedMg.toPrecision(6)))], ["Deviation %", `${deviationPct.toFixed(2)}%`]] } });
}

export function computeBanDeviationGate(input: { calculatedMg?: number; bandedMg?: number; maxDeviationPct?: number }): Result<{ deviationPct: number; status: string; tableData: TableData }> {
  const calc = input?.calculatedMg ?? 725, banded = input?.bandedMg ?? 700, max = input?.maxDeviationPct ?? 5;
  if (!pos(calc) || !pos(banded) || !pos(max) || max > 100)
    return { ok: false, error: "Require calculatedMg, bandedMg > 0 and maxDeviationPct in (0, 100]." };
  const deviationPct = ((banded - calc) / calc) * 100;
  const status = Math.abs(deviationPct) <= max ? `PASS (|deviation| <= ${max}%)` : `CHECK (|deviation| > ${max}%)`;
  return finiteOk({ ok: true, deviationPct, status, tableData: { columns: ["Dose Band Deviation Gate", "Value"], rows: [["Deviation %", `${deviationPct.toFixed(2)}%`], ["Status", status]] } });
}
