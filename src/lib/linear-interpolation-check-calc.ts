// Batch 220: Interpolated y between two points, plus x implied by a y between the same points.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeLinY(input: { x1?: number, y1?: number, x2?: number, y2?: number, x?: number }): Result<{ y: number; tableData: TableData }> {
  const x1 = input?.x1 ?? 0, y1 = input?.y1 ?? 10, x2 = input?.x2 ?? 10, y2 = input?.y2 ?? 30, x = input?.x ?? 5;
  if (!Number.isFinite(x1) || x1 < -1000000000000 || x1 > 1000000000000 || !Number.isFinite(y1) || y1 < -1000000000000 || y1 > 1000000000000 || !Number.isFinite(x2) || x2 < -1000000000000 || x2 > 1000000000000 || !Number.isFinite(y2) || y2 < -1000000000000 || y2 > 1000000000000 || !Number.isFinite(x) || x < -1000000000000 || x > 1000000000000)
    return { ok: false, error: "Require x1 in [-1000000000000, 1000000000000], y1 in [-1000000000000, 1000000000000], x2 in [-1000000000000, 1000000000000], y2 in [-1000000000000, 1000000000000], x in [-1000000000000, 1000000000000]." };
  if (x2 === x1) return { ok: false, error: "x1 and x2 must differ for interpolation." };
  const y = y1 + ((x - x1) * (y2 - y1)) / (x2 - x1);
  return finiteOk({ ok: true, y, tableData: { columns: ["Interpolate y", "Value"], rows: [["Interpolated y", String(Number(y.toPrecision(6)))]] } });
}
export function computeLinX(input: { x1?: number, y1?: number, x2?: number, y2?: number, y?: number }): Result<{ x: number; tableData: TableData }> {
  const x1 = input?.x1 ?? 0, y1 = input?.y1 ?? 10, x2 = input?.x2 ?? 10, y2 = input?.y2 ?? 30, y = input?.y ?? 20;
  if (!Number.isFinite(x1) || x1 < -1000000000000 || x1 > 1000000000000 || !Number.isFinite(y1) || y1 < -1000000000000 || y1 > 1000000000000 || !Number.isFinite(x2) || x2 < -1000000000000 || x2 > 1000000000000 || !Number.isFinite(y2) || y2 < -1000000000000 || y2 > 1000000000000 || !Number.isFinite(y) || y < -1000000000000 || y > 1000000000000)
    return { ok: false, error: "Require x1 in [-1000000000000, 1000000000000], y1 in [-1000000000000, 1000000000000], x2 in [-1000000000000, 1000000000000], y2 in [-1000000000000, 1000000000000], y in [-1000000000000, 1000000000000]." };
  if (y2 === y1) return { ok: false, error: "y1 and y2 must differ to solve for x." };
  const x = x1 + ((y - y1) * (x2 - x1)) / (y2 - y1);
  return finiteOk({ ok: true, x, tableData: { columns: ["Solve for x", "Value"], rows: [["Solved x", String(Number(x.toPrecision(6)))]] } });
}
