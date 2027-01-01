// Batch 225: Plasmid mass per reaction from total mass and reaction count, plus total plasmid mass from mass per reaction and reaction count.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computePmaPerReaction(input: { totalPlasmidNg?: number, reactionCount?: number }): Result<{ plasmidNgPerReaction: number; tableData: TableData }> {
  const totalPlasmidNg = input?.totalPlasmidNg ?? 500, reactionCount = input?.reactionCount ?? 10;
  if (!(totalPlasmidNg >= 0 && totalPlasmidNg <= 1000000000 && Number.isInteger(reactionCount) && reactionCount >= 1 && reactionCount <= 1000000))
    return { ok: false, error: "Require total plasmid mass in [0, 1000000000] ng and a whole reaction count in [1, 1000000]." };
  const plasmidNgPerReaction = totalPlasmidNg / reactionCount;
  return finiteOk({ ok: true, plasmidNgPerReaction, tableData: { columns: ["Plasmid Mass per Reaction", "Value"], rows: [["Plasmid mass per reaction (ng)", fmt(plasmidNgPerReaction)]] } });
}
export function computePmaTotal(input: { plasmidNgPerReaction?: number, reactionCount?: number }): Result<{ totalPlasmidNg: number; tableData: TableData }> {
  const plasmidNgPerReaction = input?.plasmidNgPerReaction ?? 50, reactionCount = input?.reactionCount ?? 10;
  if (!(plasmidNgPerReaction >= 0 && plasmidNgPerReaction <= 1000000000 && Number.isInteger(reactionCount) && reactionCount >= 1 && reactionCount <= 1000000 && plasmidNgPerReaction * reactionCount <= 1000000000))
    return { ok: false, error: "Require plasmid mass per reaction in [0, 1000000000] ng, a whole reaction count in [1, 1000000], and an implied total mass <= 1000000000 ng." };
  const totalPlasmidNg = plasmidNgPerReaction * reactionCount;
  return finiteOk({ ok: true, totalPlasmidNg, tableData: { columns: ["Plasmid Mass per Reaction", "Value"], rows: [["Total plasmid mass (ng)", fmt(totalPlasmidNg)]] } });
}
