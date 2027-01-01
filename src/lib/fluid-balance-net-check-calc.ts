// Batch 222: Net fluid balance (intake minus output, signed), plus intake implied by a net balance and output.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeFbnNet(input: { intakeMl?: number, outputMl?: number }): Result<{ netMl: number; tableData: TableData }> {
  const intakeMl = input?.intakeMl ?? 2500, outputMl = input?.outputMl ?? 2000;
  if (!(intakeMl >= 0 && intakeMl <= 10000000 && outputMl >= 0 && outputMl <= 10000000))
    return { ok: false, error: "Require intakeMl and outputMl each in [0, 10000000]." };
  const netMl = intakeMl - outputMl;
  return finiteOk({ ok: true, netMl, tableData: { columns: ["Fluid Balance (Net)", "Value"], rows: [["Net balance (mL, intake - output)", fmt(netMl)]] } });
}
export function computeFbnIntake(input: { netMl?: number, outputMl?: number }): Result<{ intakeMl: number; tableData: TableData }> {
  const netMl = input?.netMl ?? 500, outputMl = input?.outputMl ?? 2000;
  if (!(netMl >= -10000000 && netMl <= 10000000 && outputMl >= 0 && outputMl <= 10000000 && netMl + outputMl >= 0))
    return { ok: false, error: "Require netMl in [-10000000, 10000000], outputMl in [0, 10000000], and netMl + outputMl >= 0 (intake cannot be negative)." };
  const intakeMl = netMl + outputMl;
  if (intakeMl > 10000000) return { ok: false, error: "Implied intake exceeds the supported maximum 10000000 mL." };
  return finiteOk({ ok: true, intakeMl, tableData: { columns: ["Fluid Balance (Net)", "Value"], rows: [["Intake (mL)", fmt(intakeMl)]] } });
}
