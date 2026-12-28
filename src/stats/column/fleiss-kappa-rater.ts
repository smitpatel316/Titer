// Fleiss' Multi-Rater Kappa with Fleiss (1979) Exact Null Variance & Per-Category Kappa (Roadmap S2-158).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type FleissParseResult =
  | { ok: true; counts: number[][]; categoryNames?: string[] }
  | { ok: false; error: string };

export function parseFleissMatrixText(text: string): FleissParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { ok: false, error: "Enter at least 2 subject rows of category counts." };

  let categoryNames: string[] | undefined;
  const counts: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;\s]+/).map((p) => p.trim()).filter(Boolean);
    if (i === 0) {
      const p0 = parts[0] ?? "";
      if (!/^-?\d/.test(p0) && /[a-zA-Z]/.test(p0) && !/^(nan|inf)/i.test(p0)) {
        categoryNames = parts;
        continue;
      }
    }
    const row: number[] = [];
    for (let j = 0; j < parts.length; j++) {
      const v = parseStrictFinite(parts[j]);
      if (v === null || !Number.isInteger(v) || v < 0) {
        return { ok: false, error: `Row ${i + 1}, col ${j + 1} ("${parts[j]}") must be a non-negative integer.` };
      }
      row.push(v);
    }
    counts.push(row);
  }
  if (counts.length < 2) return { ok: false, error: "At least 2 subjects are required." };
  return { ok: true, counts, categoryNames };
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}

const normCdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

function landisKoch(kappa: number): string {
  if (kappa < 0) return "Poor";
  if (kappa <= 0.2) return "Slight";
  if (kappa <= 0.4) return "Fair";
  if (kappa <= 0.6) return "Moderate";
  if (kappa <= 0.8) return "Substantial";
  return "Almost Perfect";
}

export type FleissKappaResult =
  | {
      ok: true;
      subjects: number;
      categories: number;
      raters: number;
      pBar: number;
      pExpected: number;
      kappa: number;
      seNull: number;
      zStat: number;
      pValue: number;
      ciLow: number;
      ciHigh: number;
      band: string;
      categoryKappa: { category: string; pj: number; kappaJ: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeFleissKappa(input: {
  counts: number[][];
  categoryNames?: string[];
}): FleissKappaResult {
  const { counts, categoryNames } = input;
  if (!Array.isArray(counts) || counts.length < 2) {
    return { ok: false, error: "At least 2 subjects are required." };
  }
  const N = counts.length;
  const k = counts[0]?.length ?? 0;
  if (k < 2) return { ok: false, error: "At least 2 categories are required." };

  let nRaters = -1;
  for (let i = 0; i < N; i++) {
    const row = counts[i];
    if (!Array.isArray(row) || row.length !== k) {
      return { ok: false, error: `Row ${i + 1}: expected ${k} category columns.` };
    }
    let rowSum = 0;
    for (let j = 0; j < k; j++) {
      if (!Number.isInteger(row[j]) || row[j] < 0) {
        return { ok: false, error: `Row ${i + 1}, col ${j + 1}: count must be a non-negative integer.` };
      }
      rowSum += row[j];
    }
    if (rowSum < 2) return { ok: false, error: `Row ${i + 1}: must have at least 2 raters.` };
    if (nRaters < 0) nRaters = rowSum;
    else if (rowSum !== nRaters) {
      return { ok: false, error: `Row ${i + 1}: total raters (${rowSum}) must match row 1 (${nRaters}).` };
    }
  }

  const pj = new Array<number>(k).fill(0);
  let pBarSum = 0;
  for (let i = 0; i < N; i++) {
    let sqSum = 0;
    for (let j = 0; j < k; j++) {
      const c = counts[i][j];
      pj[j] += c;
      sqSum += c * c;
    }
    pBarSum += (sqSum - nRaters) / (nRaters * (nRaters - 1));
  }
  for (let j = 0; j < k; j++) pj[j] /= N * nRaters;

  const pBar = pBarSum / N;
  const pExpected = pj.reduce((a, p) => a + p * p, 0);
  if (Math.abs(1 - pExpected) < 1e-12) {
    return { ok: false, error: "Degenerate rating distribution (all ratings fall in one category)." };
  }

  const kappa = (pBar - pExpected) / (1 - pExpected);

  // Fleiss (1979) exact null variance of kappa
  const sumPj = pj.reduce((a, p) => a + p, 0);
  const sumPj2 = pExpected;
  const sumPj3 = pj.reduce((a, p) => a + p * p * p, 0);
  const denom = (1 - sumPj2) ** 2;
  const numer = 2 * (sumPj2 * sumPj2 - sumPj3);
  const var0 = (2 / (N * nRaters * (nRaters - 1))) * (sumPj2 - (2 * nRaters - 3) * sumPj2 * sumPj2 + 2 * (nRaters - 2) * sumPj3) / denom;
  void numer;
  void sumPj;
  const seNull = Math.sqrt(Math.max(0, var0));
  const zStat = seNull > 0 ? kappa / seNull : 0;
  const pValue = seNull > 0 ? 2 * (1 - normCdf(Math.abs(zStat))) : 1;
  const ciLow = kappa - 1.959964 * seNull;
  const ciHigh = kappa + 1.959964 * seNull;
  const band = landisKoch(kappa);

  const categoryKappa = pj.map((p, j) => ({ p, j })).filter(({ p }) => p > 0 && p < 1).map(({ p, j }) => {
    const numJ = counts.reduce((acc, row) => acc + row[j] * (nRaters - row[j]), 0);
    const denJ = N * nRaters * (nRaters - 1) * p * (1 - p);
    const kj = denJ > 1e-12 ? 1 - numJ / denJ : 0;
    return { category: categoryNames?.[j] || `Cat ${j + 1}`, pj: p, kappaJ: kj };
  });

  return {
    ok: true,
    subjects: N,
    categories: k,
    raters: nRaters,
    pBar,
    pExpected,
    kappa,
    seNull,
    zStat,
    pValue,
    ciLow,
    ciHigh,
    band,
    categoryKappa,
    tableData: {
      columns: ["Metric", "Value", "Detail"],
      rows: [
        ["Fleiss' κ", kappa.toFixed(4), band],
        ["95% CI (null SE)", `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, `SE₀ = ${seNull.toFixed(4)}`],
        ["z / p-value", `${zStat.toFixed(3)} / ${pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4)}`, `N=${N}, n=${nRaters}, k=${k}`],
        ["P̄ / Pₑ", `${pBar.toFixed(4)} / ${pExpected.toFixed(4)}`, "Observed vs chance agreement"],
        ...categoryKappa.map((c) => [`κ (${c.category})`, c.kappaJ.toFixed(4), `p_j = ${c.pj.toFixed(3)}`]),
      ],
    },
  };
}
