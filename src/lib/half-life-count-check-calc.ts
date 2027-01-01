// Batch 225: Elapsed half-life count from elapsed time and half-life, plus elapsed time from half-life count and half-life.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeHlcCount(input: { elapsedHours?: number, halfLifeHours?: number }): Result<{ halfLifeCount: number; tableData: TableData }> {
  const elapsedHours = input?.elapsedHours ?? 24, halfLifeHours = input?.halfLifeHours ?? 6;
  if (!(elapsedHours >= 0 && elapsedHours <= 1000000 && halfLifeHours > 0 && halfLifeHours <= 1000000 && elapsedHours / halfLifeHours <= 1000000))
    return { ok: false, error: "Require elapsed time in [0, 1000000] hours, half-life in (0, 1000000] hours, and an implied half-life count <= 1000000." };
  const halfLifeCount = elapsedHours / halfLifeHours;
  return finiteOk({ ok: true, halfLifeCount, tableData: { columns: ["Half-Life Count", "Value"], rows: [["Elapsed half-lives", fmt(halfLifeCount)]] } });
}
export function computeHlcElapsed(input: { halfLifeCount?: number, halfLifeHours?: number }): Result<{ elapsedHours: number; tableData: TableData }> {
  const halfLifeCount = input?.halfLifeCount ?? 4, halfLifeHours = input?.halfLifeHours ?? 6;
  if (!(halfLifeCount >= 0 && halfLifeCount <= 1000000 && halfLifeHours > 0 && halfLifeHours <= 1000000 && halfLifeCount * halfLifeHours <= 1000000))
    return { ok: false, error: "Require elapsed half-lives in [0, 1000000], half-life in (0, 1000000] hours, and an implied elapsed time <= 1000000 hours." };
  const elapsedHours = halfLifeCount * halfLifeHours;
  return finiteOk({ ok: true, elapsedHours, tableData: { columns: ["Half-Life Count", "Value"], rows: [["Elapsed time (hours)", fmt(elapsedHours)]] } });
}
