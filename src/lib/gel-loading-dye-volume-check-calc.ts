// Batch 222: Loading dye volume for a sample at a stated dye fold (dye = sample / (fold - 1), e.g. 6x dye is 1 part dye + 5 parts sample), plus sample volume from dye volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeGldDye(input: { sampleVolumeUl?: number, dyeFold?: number }): Result<{ dyeVolumeUl: number; tableData: TableData }> {
  const sampleVolumeUl = input?.sampleVolumeUl ?? 25, dyeFold = input?.dyeFold ?? 6;
  if (!(sampleVolumeUl >= 0 && sampleVolumeUl <= 1000000 && dyeFold > 1 && dyeFold <= 1000))
    return { ok: false, error: "Require sampleVolumeUl in [0, 1000000] and dyeFold in (1, 1000]." };
  const dyeVolumeUl = sampleVolumeUl / (dyeFold - 1);
  if (dyeVolumeUl > 1000000) return { ok: false, error: "Implied dye volume exceeds the supported maximum 1000000 uL." };
  return finiteOk({ ok: true, dyeVolumeUl, tableData: { columns: ["Gel Loading Dye Volume", "Value"], rows: [["Dye volume (uL)", fmt(dyeVolumeUl)]] } });
}
export function computeGldSample(input: { dyeVolumeUl?: number, dyeFold?: number }): Result<{ sampleVolumeUl: number; tableData: TableData }> {
  const dyeVolumeUl = input?.dyeVolumeUl ?? 5, dyeFold = input?.dyeFold ?? 6;
  if (!(dyeVolumeUl >= 0 && dyeVolumeUl <= 1000000 && dyeFold > 1 && dyeFold <= 1000))
    return { ok: false, error: "Require dyeVolumeUl in [0, 1000000] and dyeFold in (1, 1000]." };
  const sampleVolumeUl = dyeVolumeUl * (dyeFold - 1);
  if (sampleVolumeUl > 1000000) return { ok: false, error: "Implied sample volume exceeds the supported maximum 1000000 uL." };
  return finiteOk({ ok: true, sampleVolumeUl, tableData: { columns: ["Gel Loading Dye Volume", "Value"], rows: [["Sample volume (uL)", fmt(sampleVolumeUl)]] } });
}
