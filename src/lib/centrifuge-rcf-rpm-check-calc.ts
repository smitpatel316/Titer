// Batch 220: Relative centrifugal force from rotor radius and RPM, plus RPM needed for a target RCF.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeCrcRcf(input: { radiusCm?: number, rpm?: number }): Result<{ rcfG: number; tableData: TableData }> {
  const radiusCm = input?.radiusCm ?? 10, rpm = input?.rpm ?? 3000;
  if (!Number.isFinite(radiusCm) || radiusCm <= 0 || radiusCm > 1000 || !Number.isFinite(rpm) || rpm < 0 || rpm > 1000000)
    return { ok: false, error: "Require radiusCm in (0, 1000], rpm in [0, 1000000]." };
  const rcfG = 1.118e-5 * radiusCm * rpm * rpm;
  return finiteOk({ ok: true, rcfG, tableData: { columns: ["RCF from RPM", "Value"], rows: [["RCF (\u00d7g)", String(Number(rcfG.toPrecision(6)))]] } });
}
export function computeCrcRpm(input: { targetRcfG?: number, radiusCm?: number }): Result<{ rpm: number; tableData: TableData }> {
  const targetRcfG = input?.targetRcfG ?? 1006.2, radiusCm = input?.radiusCm ?? 10;
  if (!Number.isFinite(targetRcfG) || targetRcfG < 0 || targetRcfG > 1000000000 || !Number.isFinite(radiusCm) || radiusCm <= 0 || radiusCm > 1000)
    return { ok: false, error: "Require targetRcfG in [0, 1000000000], radiusCm in (0, 1000]." };
  const rpm = Math.sqrt(targetRcfG / (1.118e-5 * radiusCm));
  return finiteOk({ ok: true, rpm, tableData: { columns: ["RPM from RCF", "Value"], rows: [["Speed (RPM)", String(Number(rpm.toPrecision(6)))]] } });
}
