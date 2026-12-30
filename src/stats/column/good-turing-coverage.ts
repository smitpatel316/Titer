// Good-Turing sample coverage estimator (Roadmap S2-364).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseGoodTuringCountsText(raw: string): Result<{ counts: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 non-negative integer counts." };
  const counts: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer count "${t}".` };
    counts.push(v);
  }
  if (!counts.some((c) => c > 0)) return { ok: false, error: "At least one count must be > 0." };
  return { ok: true, counts };
}

export function computeGoodTuringCoverage(input: { counts: number[] }): Result<{
  totalN: number; singletons: number; doubletons: number; coverage: number; unseenMass: number; coveragePct: number; extraDepthHint: number; tableData: TableData;
}> {
  const counts = input?.counts;
  if (!Array.isArray(counts) || counts.length < 2 || counts.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide at least 2 non-negative finite integer counts." };
  }
  const obs = counts.filter((c) => c > 0);
  if (obs.length === 0) return { ok: false, error: "At least one count must be > 0." };
  const totalN = obs.reduce((s, c) => s + c, 0);
  const singletons = obs.filter((c) => c === 1).length;
  const doubletons = obs.filter((c) => c === 2).length;
  const unseenMass = singletons / totalN;
  const coverage = Math.max(0, 1 - unseenMass);
  const coveragePct = coverage * 100;
  const extraDepthHint = singletons > 0 && coverage < 0.99 ? Math.ceil(totalN * 0.5) : 0;
  return finiteOk({ ok: true, totalN, singletons, doubletons, coverage, unseenMass, coveragePct, extraDepthHint, tableData: {
    columns: ["Good-Turing Metric", "Value", "Notes"],
    rows: [
      ["Sample Coverage (1 - f₁/N)", `${coveragePct.toFixed(2)}%`, `N=${totalN}`],
      ["Unseen Mass (f₁/N)", unseenMass.toFixed(4), `f₁=${singletons}, f₂=${doubletons}`],
      ["Extra Depth Hint", extraDepthHint > 0 ? `+${extraDepthHint} reads` : "Sufficient (>=99%)", "Heuristic guidance"],
    ],
  }});
}
