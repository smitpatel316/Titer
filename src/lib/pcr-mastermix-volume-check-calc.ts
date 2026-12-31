// Batch 220: Total mastermix volume for a reaction count with overage, plus reactions a prepared volume supports.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computePmvTotal(input: { volumePerReactionUl?: number, reactions?: number, overagePercent?: number }): Result<{ totalVolumeUl: number; tableData: TableData }> {
  const volumePerReactionUl = input?.volumePerReactionUl ?? 20, reactions = input?.reactions ?? 24, overagePercent = input?.overagePercent ?? 10;
  if (!Number.isFinite(volumePerReactionUl) || volumePerReactionUl <= 0 || volumePerReactionUl > 1000000 || !Number.isFinite(reactions) || !Number.isInteger(reactions) || reactions < 0 || reactions > 1000000 || !Number.isFinite(overagePercent) || overagePercent < 0 || overagePercent > 1000)
    return { ok: false, error: "Require volumePerReactionUl in (0, 1000000], integer reactions in [0, 1000000], overagePercent in [0, 1000]." };
  const totalVolumeUl = volumePerReactionUl * reactions * (1 + overagePercent / 100);
  return finiteOk({ ok: true, totalVolumeUl, tableData: { columns: ["Total Volume", "Value"], rows: [["Total volume (\u00b5L)", String(Number(totalVolumeUl.toPrecision(6)))]] } });
}
export function computePmvReactions(input: { totalVolumeUl?: number, volumePerReactionUl?: number, overagePercent?: number }): Result<{ reactions: number; wholeReactions: number; tableData: TableData }> {
  const totalVolumeUl = input?.totalVolumeUl ?? 528, volumePerReactionUl = input?.volumePerReactionUl ?? 20, overagePercent = input?.overagePercent ?? 10;
  if (!Number.isFinite(totalVolumeUl) || totalVolumeUl < 0 || totalVolumeUl > 1000000000 || !Number.isFinite(volumePerReactionUl) || volumePerReactionUl <= 0 || volumePerReactionUl > 1000000 || !Number.isFinite(overagePercent) || overagePercent < 0 || overagePercent > 1000)
    return { ok: false, error: "Require totalVolumeUl in [0, 1000000000], volumePerReactionUl in (0, 1000000], overagePercent in [0, 1000]." };
  const reactions = totalVolumeUl / (volumePerReactionUl * (1 + overagePercent / 100));
  // A prepared volume supports whole reactions only; the exact
  // quotient alone overstates usable reactions (23.95 != 24).
  const wholeReactions = Math.floor(reactions + Math.max(1e-12, reactions * 1e-12));
  return finiteOk({ ok: true, reactions, wholeReactions, tableData: { columns: ["Reactions Supported", "Value"], rows: [["Reactions (exact)", String(reactions)], ["Whole reactions supported", String(wholeReactions)]] } });
}
