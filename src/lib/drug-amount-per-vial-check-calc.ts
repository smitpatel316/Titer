// Batch 225: Drug amount per vial from concentration and vial volume, plus concentration from amount and vial volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeDavAmount(input: { concentrationMgPerMl?: number, vialVolumeMl?: number }): Result<{ drugAmountMg: number; tableData: TableData }> {
  const concentrationMgPerMl = input?.concentrationMgPerMl ?? 10, vialVolumeMl = input?.vialVolumeMl ?? 20;
  if (!(concentrationMgPerMl >= 0 && concentrationMgPerMl <= 1000000 && vialVolumeMl >= 0 && vialVolumeMl <= 1000000 && concentrationMgPerMl * vialVolumeMl <= 1000000000))
    return { ok: false, error: "Require concentration in [0, 1000000] mg/mL, vial volume in [0, 1000000] mL, and an implied drug amount <= 1000000000 mg." };
  const drugAmountMg = concentrationMgPerMl * vialVolumeMl;
  return finiteOk({ ok: true, drugAmountMg, tableData: { columns: ["Drug Amount per Vial", "Value"], rows: [["Drug amount per vial (mg)", fmt(drugAmountMg)]] } });
}
export function computeDavConcentration(input: { drugAmountMg?: number, vialVolumeMl?: number }): Result<{ concentrationMgPerMl: number; tableData: TableData }> {
  const drugAmountMg = input?.drugAmountMg ?? 200, vialVolumeMl = input?.vialVolumeMl ?? 20;
  if (!(drugAmountMg >= 0 && drugAmountMg <= 1000000000 && vialVolumeMl > 0 && vialVolumeMl <= 1000000 && drugAmountMg / vialVolumeMl <= 1000000))
    return { ok: false, error: "Require drug amount in [0, 1000000000] mg, vial volume in (0, 1000000] mL, and an implied concentration <= 1000000 mg/mL." };
  const concentrationMgPerMl = drugAmountMg / vialVolumeMl;
  return finiteOk({ ok: true, concentrationMgPerMl, tableData: { columns: ["Drug Amount per Vial", "Value"], rows: [["Concentration (mg/mL)", fmt(concentrationMgPerMl)]] } });
}
