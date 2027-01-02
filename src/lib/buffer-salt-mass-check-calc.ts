// Batch 227: Buffer salt mass from salt concentration and buffer volume, plus buffer volume from salt mass and salt concentration.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeBsmMass(input: { saltConcentrationMgPerMl?: number, bufferVolumeMl?: number }): Result<{ saltMassMg: number; tableData: TableData }> {
  const saltConcentrationMgPerMl = input?.saltConcentrationMgPerMl ?? 50, bufferVolumeMl = input?.bufferVolumeMl ?? 100;
  if (!(saltConcentrationMgPerMl >= 0 && saltConcentrationMgPerMl <= 1000000 && bufferVolumeMl > 0 && bufferVolumeMl <= 1000000 && saltConcentrationMgPerMl * bufferVolumeMl <= 1000000000000))
    return { ok: false, error: "Require salt concentration in [0, 1000000] mg/mL, buffer volume in (0, 1000000] mL, and an implied salt mass <= 1000000000000 mg." };
  const saltMassMg = saltConcentrationMgPerMl * bufferVolumeMl;
  return finiteOk({ ok: true, saltMassMg, tableData: { columns: ["Buffer Salt Mass", "Value"], rows: [["Salt mass (mg)", fmt(saltMassMg)]] } });
}
export function computeBsmVolume(input: { saltMassMg?: number, saltConcentrationMgPerMl?: number }): Result<{ bufferVolumeMl: number; tableData: TableData }> {
  const saltMassMg = input?.saltMassMg ?? 5000, saltConcentrationMgPerMl = input?.saltConcentrationMgPerMl ?? 50;
  if (!(saltMassMg >= 0 && saltMassMg <= 1000000000000 && saltConcentrationMgPerMl > 0 && saltConcentrationMgPerMl <= 1000000 && saltMassMg / saltConcentrationMgPerMl <= 1000000))
    return { ok: false, error: "Require salt mass in [0, 1000000000000] mg, salt concentration in (0, 1000000] mg/mL, and an implied buffer volume <= 1000000 mL." };
  const bufferVolumeMl = saltMassMg / saltConcentrationMgPerMl;
  return finiteOk({ ok: true, bufferVolumeMl, tableData: { columns: ["Buffer Salt Mass", "Value"], rows: [["Buffer volume (mL)", fmt(bufferVolumeMl)]] } });
}
