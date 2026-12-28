// Weighted Kappa & Gwet's AC1 Agreement (Roadmap S2-127).
// Square rater x rater contingency table: observed agreement, Cohen's
// kappa, linear/quadratic weighted kappa, and Gwet's AC1 (prevalence-
// robust chance correction).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseTableText(
  text: string,
): { ok: true; table: number[][] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const table: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    const row: number[] = [];
    for (const p of parts) {
      const v = parseStrictFinite(p);
      if (v === null) return { ok: false, error: `Row ${i + 1} contains non-finite or invalid numbers.` };
      row.push(v);
    }
    if (row.length > 0) table.push(row);
  }
  if (table.length === 0) return { ok: false, error: "No valid table rows found." };
  return { ok: true, table };
}

export type KappaGwetResult =
  | {
      ok: true; k: number; n: number;
      observedAgreement: number; kappa: number;
      weightedKappaLinear: number; weightedKappaQuadratic: number;
      gwetAc1: number; chanceAgreementKappa: number; chanceAgreementGwet: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeWeightedKappaGwet(table: number[][]): KappaGwetResult {
  if (!Array.isArray(table) || table.length < 2)
    return { ok: false, error: "Table must be at least 2x2 (categories x categories)." };
  const k = table.length;
  let n = 0;
  const rowTot = new Array<number>(k).fill(0);
  const colTot = new Array<number>(k).fill(0);
  for (let i = 0; i < k; i++) {
    if (!Array.isArray(table[i]) || table[i].length !== k)
      return { ok: false, error: `Table must be square (${k}x${k}); row ${i + 1} has ${Array.isArray(table[i]) ? table[i].length : 0} entries.` };
    for (let j = 0; j < k; j++) {
      const v = table[i][j];
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v))
        return { ok: false, error: `Cell (${i + 1},${j + 1}) must be a finite integer count >= 0.` };
      n += v; rowTot[i] += v; colTot[j] += v;
    }
  }
  if (!(n > 0) || !Number.isFinite(n)) return { ok: false, error: "Table total must be finite and > 0." };
  const p = table.map((row) => row.map((v) => v / n));
  const pr = rowTot.map((v) => v / n);
  const pc = colTot.map((v) => v / n);
  let po = 0;
  for (let i = 0; i < k; i++) po += p[i][i];
  let pe = 0;
  for (let i = 0; i < k; i++) pe += pr[i] * pc[i];
  if (pe >= 1)
    return { ok: false, error: "Chance agreement is 1 (all ratings in one category); kappa is undefined." };
  const kappa = (po - pe) / (1 - pe);
  const weighted = (power: 1 | 2): number => {
    let poW = 0; let peW = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const w = 1 - Math.pow(Math.abs(i - j) / (k - 1), power);
      poW += w * p[i][j];
      peW += w * pr[i] * pc[j];
    }
    return (poW - peW) / (1 - peW);
  };
  // Gwet AC1: pi_i = mean of the two raters' marginal proportions.
  let peGwet = 0;
  for (let i = 0; i < k; i++) {
    const pi = (pr[i] + pc[i]) / 2;
    peGwet += pi * (1 - pi);
  }
  peGwet /= k - 1;
  const gwetAc1 = (po - peGwet) / (1 - peGwet);
  const wkL = weighted(1);
  const wkQ = weighted(2);
  const f = (v: number) => v.toFixed(4);
  return {
    ok: true, k, n, observedAgreement: po, kappa,
    weightedKappaLinear: wkL, weightedKappaQuadratic: wkQ,
    gwetAc1, chanceAgreementKappa: pe, chanceAgreementGwet: peGwet,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Observed agreement", f(po), `${k} categories, n=${n}`],
        ["Cohen's kappa", f(kappa), `chance agreement ${f(pe)}`],
        ["Weighted kappa (linear)", f(wkL), "Cicchetti-Allison weights"],
        ["Weighted kappa (quadratic)", f(wkQ), "Fleiss-Cohen weights"],
        ["Gwet's AC1", f(gwetAc1), `chance agreement ${f(peGwet)} (prevalence-robust)`],
      ],
    },
  };
}
