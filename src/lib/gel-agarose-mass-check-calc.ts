// Batch 221: Agarose mass for a gel percentage and volume, plus gel percentage from mass and volume.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeGamMass(input: { percentWv?: number, volumeMl?: number }): Result<{ agaroseG: number; tableData: TableData }> {
  const percentWv = input?.percentWv ?? 1, volumeMl = input?.volumeMl ?? 100;
  if (!Number.isFinite(percentWv) || percentWv <= 0 || percentWv > 20 || !Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl > 100000)
    return { ok: false, error: "Require percentWv in (0, 20], volumeMl in (0, 100000]." };
  const agaroseG = percentWv * volumeMl / 100;
  return finiteOk({ ok: true, agaroseG, tableData: { columns: ["Agarose (g)", "Value"], rows: [["Agarose (g)", String(Number(agaroseG.toPrecision(6)))]] } });
}
export function computeGamPercent(input: { agaroseG?: number, volumeMl?: number }): Result<{ percentWv: number; tableData: TableData }> {
  const agaroseG = input?.agaroseG ?? 1, volumeMl = input?.volumeMl ?? 100;
  if (!Number.isFinite(agaroseG) || agaroseG < 0 || agaroseG > 10000 || !Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl > 100000)
    return { ok: false, error: "Require agaroseG in [0, 10000], volumeMl in (0, 100000]." };
  const percentWv = agaroseG / volumeMl * 100;
  if (percentWv > 20) return { ok: false, error: "Implied agarose percentage exceeds the supported maximum 20% w/v." };
  return finiteOk({ ok: true, percentWv, tableData: { columns: ["Agarose (% w/v)", "Value"], rows: [["Agarose (% w/v)", String(Number(percentWv.toPrecision(6)))]] } });
}
