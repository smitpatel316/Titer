// Cody (1975) transect beta turnover beta_C = (g + l)/2 (Roadmap S2-401).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCodyText(raw: string): Result<{ gains: number; losses: number }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length !== 2) return { ok: false, error: "Enter 2 non-negative integers: g (gains) l (losses)." };
  const [gains, losses] = toks.map(Number);
  if (![gains, losses].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Gains and losses must be non-negative integers." };
  }
  return { ok: true, gains, losses };
}

export function computeCodyBeta(input: { gains: number; losses: number }): Result<{
  betaC: number; totalTurnover: number; netChange: number; tableData: TableData;
}> {
  const g = input?.gains; const l = input?.losses;
  if (![g, l].every((v) => Number.isFinite(v) && Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Gains and losses must be non-negative finite integers." };
  }
  const totalTurnover = g + l;
  const betaC = totalTurnover / 2;
  const netChange = g - l;
  return finiteOk({
    ok: true, betaC, totalTurnover, netChange,
    tableData: {
      columns: ["Cody Beta Metric", "Value", "Notes"],
      rows: [
        ["beta_C", betaC.toFixed(2), "(g + l) / 2"],
        ["Total turnover", String(totalTurnover), "g + l"],
        ["Net change", String(netChange), "g - l"],
      ],
    },
  });
}
