// Batch 224: Elimination rate constant from half-life (ln 2 divided by half-life), plus half-life from the elimination rate constant.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeErkRate(input: { halfLifeHours?: number }): Result<{ ratePerHour: number; tableData: TableData }> {
  const halfLifeHours = input?.halfLifeHours ?? 6;
  if (!(halfLifeHours > 0 && halfLifeHours <= 100000))
    return { ok: false, error: "Require half-life in (0, 100000] hours." };
  let ratePerHour = Math.LN2 / halfLifeHours;
  if (ratePerHour > 1000 * (1 + 1e-9)) return { ok: false, error: "Implied elimination rate constant exceeds the supported maximum 1000." };
  ratePerHour = Math.min(ratePerHour, 1000);
  return finiteOk({ ok: true, ratePerHour, tableData: { columns: ["Elimination Rate Constant", "Value"], rows: [["Elimination rate constant (1/h)", fmt(ratePerHour)]] } });
}
export function computeErkHalfLife(input: { ratePerHour?: number }): Result<{ halfLifeHours: number; tableData: TableData }> {
  const ratePerHour = input?.ratePerHour ?? 0.11552453009332421;
  if (!(ratePerHour > 0 && ratePerHour <= 1000))
    return { ok: false, error: "Require elimination rate constant in (0, 1000] per hour." };
  let halfLifeHours = Math.LN2 / ratePerHour;
  if (halfLifeHours > 100000 * (1 + 1e-9)) return { ok: false, error: "Implied half-life exceeds the supported maximum 100000." };
  halfLifeHours = Math.min(halfLifeHours, 100000);
  return finiteOk({ ok: true, halfLifeHours, tableData: { columns: ["Elimination Rate Constant", "Value"], rows: [["Half-life (h)", fmt(halfLifeHours)]] } });
}
