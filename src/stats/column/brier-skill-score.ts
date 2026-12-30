// Brier Score & Brier Skill Score calibration summary (Roadmap S2-331).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseBrierPairsText(raw: string): Result<{ probs: number[]; outcomes: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 paired rows: probability(0..1) outcome(0|1)." };
  }
  const probs: number[] = [];
  const outcomes: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 numbers (prob outcome).` };
    }
    const p = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(p) || p < 0 || p > 1) {
      return { ok: false, error: `Row ${i + 1}: probability must be in [0, 1].` };
    }
    if (y !== 0 && y !== 1) {
      return { ok: false, error: `Row ${i + 1}: outcome must be 0 or 1.` };
    }
    probs.push(p);
    outcomes.push(y);
  }
  return finiteOk({ ok: true, probs, outcomes });
}

export interface BrierSkillResult {
  n: number;
  baseRate: number;
  brierScore: number;
  refBrierScore: number;
  brierSkillScore: number;
  meanPredicted: number;
  tableData: TableData;
}

export function computeBrierSkillScore(input: {
  probs: number[];
  outcomes: number[];
}): Result<BrierSkillResult> {
  const { probs, outcomes } = input ?? {};
  if (!Array.isArray(probs) || !Array.isArray(outcomes) || probs.length < 5 || probs.length !== outcomes.length) {
    return { ok: false, error: "Provide at least 5 paired probability/outcome observations." };
  }
  for (let i = 0; i < probs.length; i++) {
    if (!Number.isFinite(probs[i]) || probs[i] < 0 || probs[i] > 1) {
      return { ok: false, error: `Entry ${i + 1}: probability must be in [0, 1].` };
    }
    if (outcomes[i] !== 0 && outcomes[i] !== 1) {
      return { ok: false, error: `Entry ${i + 1}: outcome must be 0 or 1.` };
    }
  }
  const n = probs.length;
  const baseRate = outcomes.reduce((s, v) => s + v, 0) / n;
  const meanPredicted = probs.reduce((s, v) => s + v, 0) / n;
  const refBrierScore = baseRate * (1 - baseRate);
  if (refBrierScore <= 1e-12) {
    return { ok: false, error: "Constant outcomes (base rate 0 or 1); BSS is undefined." };
  }
  let sqErr = 0;
  for (let i = 0; i < n; i++) {
    const d = probs[i] - outcomes[i];
    sqErr += d * d;
  }
  const brierScore = sqErr / n;
  const brierSkillScore = 1 - brierScore / refBrierScore;

  const tableData: TableData = {
    columns: ["Brier Skill Metric", "Value", "Interpretation"],
    rows: [
      ["Pairs (n) / Base Rate", `${n} / ${baseRate.toFixed(3)}`, `Mean pred = ${meanPredicted.toFixed(3)}`],
      ["Brier Score (BS)", brierScore.toFixed(4), "0 = perfect forecast"],
      ["Reference BS_ref", refBrierScore.toFixed(4), "Climatology p̄·(1 - p̄)"],
      ["Brier Skill Score (BSS)", brierSkillScore.toFixed(4), brierSkillScore > 0 ? "Beats base-rate ref" : "Worse than / equal ref"],
    ],
  };

  return finiteOk({ ok: true, n, baseRate, brierScore, refBrierScore, brierSkillScore, meanPredicted, tableData });
}
