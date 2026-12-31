// Batch 220: Therapeutic index TD50/ED50, plus ED50 back-calculated from TD50 and a target index.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeThiIndex(input: { td50?: number, ed50?: number }): Result<{ therapeuticIndex: number; tableData: TableData }> {
  const td50 = input?.td50 ?? 100, ed50 = input?.ed50 ?? 10;
  if (!Number.isFinite(td50) || td50 < 0 || td50 > 1000000000000 || !Number.isFinite(ed50) || ed50 <= 0 || ed50 > 1000000000000)
    return { ok: false, error: "Require td50 in [0, 1000000000000], ed50 in (0, 1000000000000]." };
  const therapeuticIndex = td50 / ed50;
  return finiteOk({ ok: true, therapeuticIndex, tableData: { columns: ["Index", "Value"], rows: [["Therapeutic index", String(Number(therapeuticIndex.toPrecision(6)))]] } });
}
export function computeThiEd50(input: { td50?: number, therapeuticIndex?: number }): Result<{ ed50: number; tableData: TableData }> {
  const td50 = input?.td50 ?? 100, therapeuticIndex = input?.therapeuticIndex ?? 10;
  if (!Number.isFinite(td50) || td50 < 0 || td50 > 1000000000000 || !Number.isFinite(therapeuticIndex) || therapeuticIndex <= 0 || therapeuticIndex > 1000000000)
    return { ok: false, error: "Require td50 in [0, 1000000000000], therapeuticIndex in (0, 1000000000]." };
  const ed50 = td50 / therapeuticIndex;
  return finiteOk({ ok: true, ed50, tableData: { columns: ["ED50", "Value"], rows: [["ED50", String(Number(ed50.toPrecision(6)))]] } });
}
