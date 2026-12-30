// CLSI EP21 nonparametric total analytical error (TAE) bounds vs TE_a (Roadmap S2-288).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep21Pair {
  candidate: number;
  comparative: number;
}

export interface ClsiEp21Result {
  n: number;
  mode: "absolute" | "percent";
  taeLow: number;
  taeHigh: number;
  withinPct: number;
  teaLimit: number;
  passed: boolean;
  tableData: TableData;
}

export function parseEp21DiffsText(raw: string): Result<{ pairs: Ep21Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 paired rows: candidate, comparative." };
  }
  const pairs: Ep21Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (candidate comparative).` };
    }
    const candidate = Number(parts[0]);
    const comparative = Number(parts[1]);
    if (!Number.isFinite(candidate) || !Number.isFinite(comparative)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ candidate, comparative });
  }
  return finiteOk({ ok: true, pairs });
}

function quantileLinear(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  const f = h - lo;
  // Weighted form: (hi-lo) overflows for opposite-sign extremes.
  return sorted[lo] * (1 - f) + sorted[hi] * f;
}

export function computeClsiEp21TotalAnalyticalErr(input: {
  pairs: Ep21Pair[];
  teaLimit: number;
  mode?: "absolute" | "percent";
}): Result<ClsiEp21Result> {
  const pairs = input?.pairs;
  const teaLimit = input?.teaLimit;
  const mode = input?.mode ?? "absolute";
  if (!Array.isArray(pairs) || pairs.length < 10) {
    return { ok: false, error: "Provide at least 10 paired observations for CLSI EP21." };
  }
  if (!Number.isFinite(teaLimit) || teaLimit <= 0) {
    return { ok: false, error: "Allowable total error TE_a must be finite and > 0." };
  }
  if (mode !== "absolute" && mode !== "percent") {
    return { ok: false, error: `Invalid mode "${String(mode)}". Use "absolute" or "percent".` };
  }
  const diffs: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.candidate) || !Number.isFinite(p.comparative)) {
      return { ok: false, error: `Pair ${i + 1}: values must be finite.` };
    }
    if (mode === "percent") {
      if (p.comparative === 0) {
        return { ok: false, error: `Pair ${i + 1}: comparative value cannot be zero in percent mode.` };
      }
      diffs.push(((p.candidate - p.comparative) / p.comparative) * 100);
    } else {
      diffs.push(p.candidate - p.comparative);
    }
    if (!Number.isFinite(diffs[diffs.length - 1])) {
      return { ok: false, error: `Pair ${i + 1}: difference is not finite (overflow).` };
    }
  }
  const sorted = [...diffs].sort((a, b) => a - b);
  const taeLow = quantileLinear(sorted, 0.025);
  const taeHigh = quantileLinear(sorted, 0.975);
  if (!Number.isFinite(taeLow) || !Number.isFinite(taeHigh)) {
    return { ok: false, error: "TAE interval is not finite (overflow)." };
  }
  const within = diffs.filter((d) => Math.abs(d) <= teaLimit).length;
  const withinPct = (within / diffs.length) * 100;
  const passed = taeLow >= -teaLimit && taeHigh <= teaLimit;
  const unit = mode === "percent" ? "%" : "";

  const tableData: TableData = {
    columns: ["CLSI EP21 TAE Metric", "Value", "Verdict / Note"],
    rows: [
      ["Pairs (n) / Mode", `${diffs.length} (${mode})`, `TE_a = ±${teaLimit}${unit}`],
      ["Lower TAE (2.5th pct)", `${taeLow.toFixed(3)}${unit}`, taeLow >= -teaLimit ? "OK" : "Below −TE_a"],
      ["Upper TAE (97.5th pct)", `${taeHigh.toFixed(3)}${unit}`, taeHigh <= teaLimit ? "OK" : "Above +TE_a"],
      ["Observations within ±TE_a", `${within}/${diffs.length} (${withinPct.toFixed(1)}%)`, passed ? "PASS (95% TAE ≤ TE_a)" : "FAIL (exceeds TE_a)"],
    ],
  };

  return finiteOk({ ok: true, n: diffs.length, mode, taeLow, taeHigh, withinPct, teaLimit, passed, tableData });
}
