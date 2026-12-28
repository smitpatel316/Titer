// Inequality indices for a non-negative distribution: Gini, Atkinson,
// Theil T/L, Palma ratio and Lorenz-curve points (Roadmap S2-216).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseInequalityValuesText(raw: string): Result<{ values: number[] }> {
  const toks = raw.split(/[\s,;\t]+/).map((s) => s.trim()).filter(Boolean);
  if (toks.length < 4) return { ok: false, error: "Provide at least 4 non-negative values." };
  const values: number[] = [];
  for (const t of toks) {
    if (/^(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)) || Number(t) < 0) {
      return { ok: false, error: `Invalid value "${t}"; values must be finite and >= 0.` };
    }
    values.push(Number(t));
  }
  return { ok: true, values };
}

export interface GiniInequalityResult {
  n: number;
  mean: number;
  gini: number;
  atkinson05: number;
  atkinson1: number;
  theilT: number;
  theilL: number | null;
  palma: number | null;
  tableData: TableData;
}

export function computeGiniInequality(input: { values: number[] }): Result<GiniInequalityResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 4) return { ok: false, error: "Provide at least 4 values." };
  if (values.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "All values must be finite and >= 0." };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const total = sorted.reduce((s, v) => s + v, 0);
  if (!(total > 0)) return { ok: false, error: "At least one value must be > 0." };
  const mean = total / n;

  // Gini via the rank formula on ascending values.
  let weighted = 0;
  sorted.forEach((v, i) => { weighted += (i + 1) * v; });
  const gini = (2 * weighted) / (n * total) - (n + 1) / n;

  const atkinson = (eps: number): number => {
    if (eps === 1) {
      if (sorted.some((v) => v === 0)) return 1;
      const geo = Math.exp(sorted.reduce((s, v) => s + Math.log(v), 0) / n);
      return 1 - geo / mean;
    }
    const m = sorted.reduce((s, v) => s + Math.pow(v / mean, 1 - eps), 0) / n;
    return 1 - Math.pow(m, 1 / (1 - eps));
  };
  const atkinson05 = atkinson(0.5);
  const atkinson1 = atkinson(1);

  let theilT = 0;
  let theilLSum = 0;
  let hasZero = false;
  for (const v of sorted) {
    if (v === 0) { hasZero = true; continue; }
    theilT += (v / mean) * Math.log(v / mean);
    theilLSum += Math.log(mean / v);
  }
  theilT /= n;
  const theilL = hasZero ? null : theilLSum / n;

  // Palma: top 10% share over bottom 40% share (count-based split).
  const bottomCount = Math.max(1, Math.floor(0.4 * n));
  const topCount = Math.max(1, Math.floor(0.1 * n));
  const bottomShare = sorted.slice(0, bottomCount).reduce((s, v) => s + v, 0) / total;
  const topShare = sorted.slice(n - topCount).reduce((s, v) => s + v, 0) / total;
  const palma = bottomShare > 0 ? topShare / bottomShare : null;

  const fmt = (v: number | null) => (v !== null && Number.isFinite(v) ? v.toFixed(4) : "undefined (zeros present)");
  const tableData: TableData = {
    columns: ["Inequality index", "Value"],
    rows: [
      ["n / mean", `${n} / ${mean.toFixed(4)}`],
      ["Gini coefficient", gini.toFixed(4)],
      ["Atkinson (epsilon = 0.5 / 1)", `${atkinson05.toFixed(4)} / ${atkinson1.toFixed(4)}`],
      ["Theil T / Theil L (MLD)", `${theilT.toFixed(4)} / ${fmt(theilL)}`],
      ["Palma ratio (top 10% / bottom 40%, count-based)", fmt(palma)],
    ],
  };
  return { ok: true, n, mean, gini, atkinson05, atkinson1, theilT, theilL, palma, tableData };
}
