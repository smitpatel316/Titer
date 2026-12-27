// Krippendorff's Alpha Multi-Rater Reliability Suite (Roadmap S2-83).
import type { TableData } from "../../store/types";

export type KrippendorffMetric = "nominal" | "ordinal" | "interval";
export type KrippendorffReliabilityTier =
  | "Reliable (α ≥ 0.80)"
  | "Tentative (0.667 ≤ α < 0.80)"
  | "Insufficient (α < 0.667)";

export interface KrippendorffSuccess {
  ok: true;
  metric: KrippendorffMetric;
  nSubjectsTotal: number;
  nSubjectsPairable: number;
  nRaters: number;
  nCategories: number;
  nPairableValues: number;
  missingCells: number;
  missingRatePct: number;
  observedDisagreement: number;
  expectedDisagreement: number;
  alpha: number;
  percentAgreement: number;
  bootValid: number;
  bootSe: number;
  ciLow: number;
  ciHigh: number;
  tier: KrippendorffReliabilityTier;
  tableData: TableData;
}

export interface KrippendorffError {
  ok: false;
  error: string;
}

export type KrippendorffResult = KrippendorffSuccess | KrippendorffError;

const MISSING_TOKENS = new Set(["", "na", "n/a", "-", ".", "null"]);

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function parseRatingMatrix(
  text: string,
): { ok: true; matrix: (string | null)[][] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 subjects (one row per subject)." };
  }

  const matrix: (string | null)[][] = [];
  let cols = -1;
  for (let r = 0; r < lines.length; r++) {
    const line = lines[r];
    const parts = /[,;\t]/.test(line)
      ? line.split(/[,;\t]/).map((s) => s.trim())
      : line.trim().split(/\s+/).map((s) => s.trim());
    if (cols < 0) {
      cols = parts.length;
      if (cols < 2) {
        return { ok: false, error: "Each row must contain at least 2 raters." };
      }
    } else if (parts.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${parts.length}.` };
    }
    matrix.push(
      parts.map((tok) => (MISSING_TOKENS.has(tok.toLowerCase()) ? null : tok)),
    );
  }
  return { ok: true, matrix };
}

function computeAlphaForSubjects(
  pairable: number[][],
  k: number,
  metric: KrippendorffMetric,
  numericVals: number[],
): { Do: number; De: number; alpha: number; DoNom: number } | null {
  const o = Array.from({ length: k }, () => new Float64Array(k));
  const marg = new Float64Array(k);
  let n = 0;

  for (let s = 0; s < pairable.length; s++) {
    const row = pairable[s];
    const m = row.length;
    if (m < 2) continue;
    const inv = 1 / (m - 1);
    n += m;
    for (let i = 0; i < m; i++) {
      const a = row[i];
      marg[a]++;
      for (let j = 0; j < m; j++) {
        if (i === j) continue;
        o[a][row[j]] += inv;
      }
    }
  }
  if (n < 2) return null;

  let nonZeroCats = 0;
  for (let a = 0; a < k; a++) {
    if (marg[a] > 0) nonZeroCats++;
  }
  if (nonZeroCats < 2) return null;

  // Prefix sums of marginals for ordinal metric
  const pref = new Float64Array(k + 1);
  if (metric === "ordinal") {
    for (let a = 0; a < k; a++) pref[a + 1] = pref[a] + marg[a];
  }

  let obsNum = 0;
  let expNum = 0;
  let obsNomNum = 0;
  for (let a = 0; a < k; a++) {
    for (let b = 0; b < k; b++) {
      if (a === b) continue;
      obsNomNum += o[a][b];
      let d2 = 1;
      if (metric === "ordinal") {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const between = pref[hi + 1] - pref[lo] - 0.5 * (marg[a] + marg[b]);
        d2 = between * between;
      } else if (metric === "interval") {
        const diff = numericVals[a] - numericVals[b];
        d2 = diff * diff;
      }
      obsNum += o[a][b] * d2;
      expNum += marg[a] * marg[b] * d2;
    }
  }

  const Do = obsNum / n;
  const De = expNum / (n * (n - 1));
  const DoNom = obsNomNum / n;
  const alpha = De > 0 ? 1 - Do / De : 1;
  return { Do, De, alpha, DoNom };
}

export function analyzeKrippendorffAlpha(input: {
  matrix: (string | number | null)[][];
  metric?: KrippendorffMetric;
  nBoot?: number;
  seed?: number;
  confLevel?: number;
}): KrippendorffResult {
  const {
    matrix,
    metric = "nominal",
    nBoot = 1000,
    seed = 42,
    confLevel = 0.95,
  } = input;

  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { ok: false, error: "Provide at least 2 subjects." };
  }
  const nRaters = matrix[0]?.length ?? 0;
  if (nRaters < 2) {
    return { ok: false, error: "Provide at least 2 raters (columns)." };
  }
  if (!Number.isFinite(confLevel) || confLevel <= 0 || confLevel >= 1) {
    return { ok: false, error: "Confidence level must be strictly between 0 and 1." };
  }
  if (!Number.isInteger(nBoot) || nBoot < 100 || nBoot > 5000) {
    return { ok: false, error: "Bootstrap resamples must be an integer between 100 and 5,000." };
  }
  if (!Number.isInteger(seed)) {
    return { ok: false, error: "Seed must be an integer." };
  }

  const nSubjectsTotal = matrix.length;
  let missingCells = 0;
  let rawPairable: string[][] = [];
  let catSet = new Set<string>();

  for (let r = 0; r < nSubjectsTotal; r++) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.length !== nRaters) {
      return { ok: false, error: `Row ${r + 1} expected ${nRaters} columns.` };
    }
    const valid: string[] = [];
    for (let c = 0; c < nRaters; c++) {
      const cell = row[c];
      if (cell === null || cell === undefined) {
        missingCells++;
        continue;
      }
      const s = String(cell).trim();
      if (s === "" || MISSING_TOKENS.has(s.toLowerCase())) {
        missingCells++;
        continue;
      }
      valid.push(s);
    }
    if (valid.length >= 2) {
      rawPairable.push(valid);
      for (const s of valid) catSet.add(s);
    }
  }

  if (rawPairable.length < 2) {
    return { ok: false, error: "At least 2 subjects with >= 2 non-missing ratings are required." };
  }
  if (metric === "ordinal" || metric === "interval") {
    // Canonicalise numeric labels so "1", "1.0" and "01" are one category,
    // not distinct categories with identical numeric values.
    const canon: string[][] = [];
    for (const row of rawPairable) {
      const out: string[] = [];
      for (const s of row) {
        const v = parseStrictFinite(s);
        if (v === null) {
          return {
            ok: false,
            error: `Category "${s}" is not numeric; ${metric} metric requires numeric ratings.`,
          };
        }
        out.push(String(v));
      }
      canon.push(out);
    }
    rawPairable = canon;
    catSet = new Set(rawPairable.flat());
  }
  if (catSet.size < 2) {
    return { ok: false, error: "At least 2 distinct rating categories are required." };
  }

  let categories = [...catSet];
  let numericVals: number[] = [];
  if (metric === "ordinal" || metric === "interval") {
    const parsedPairs: { label: string; val: number }[] = [];
    for (const label of categories) {
      const v = parseStrictFinite(label);
      if (v === null) {
        return {
          ok: false,
          error: `Category "${label}" is not numeric; ${metric} metric requires numeric ratings.`,
        };
      }
      parsedPairs.push({ label, val: v });
    }
    parsedPairs.sort((a, b) => a.val - b.val);
    categories = parsedPairs.map((p) => p.label);
    numericVals = parsedPairs.map((p) => p.val);
  } else {
    categories.sort();
  }

  const catIdx = new Map<string, number>();
  categories.forEach((c, i) => catIdx.set(c, i));
  const pairable = rawPairable.map((row) => row.map((s) => catIdx.get(s)!));
  const nPairableValues = pairable.reduce((acc, row) => acc + row.length, 0);
  const missingRatePct = (missingCells / (nSubjectsTotal * nRaters)) * 100;

  const stats = computeAlphaForSubjects(pairable, categories.length, metric, numericVals);
  if (!stats) {
    return { ok: false, error: "Insufficient pairable ratings to compute Krippendorff's alpha." };
  }

  // Deterministic subject-level bootstrap
  const rng = mulberry32(seed);
  const bootAlphas: number[] = [];
  const sample: number[][] = new Array<number[]>(pairable.length);
  for (let b = 0; b < nBoot; b++) {
    for (let i = 0; i < pairable.length; i++) {
      sample[i] = pairable[Math.floor(rng() * pairable.length)];
    }
    const bs = computeAlphaForSubjects(sample, categories.length, metric, numericVals);
    if (bs && Number.isFinite(bs.alpha)) {
      bootAlphas.push(bs.alpha);
    }
  }
  const bootValid = bootAlphas.length;
  if (nBoot > 0 && bootValid < 0.8 * nBoot) {
    return {
      ok: false,
      error: `Too many degenerate bootstrap resamples (${bootValid}/${nBoot} valid); alpha CI is not estimable.`,
    };
  }
  const bootMean =
    bootValid > 0 ? bootAlphas.reduce((a, v) => a + v, 0) / bootValid : stats.alpha;
  const bootSe =
    bootValid > 1
      ? Math.sqrt(bootAlphas.reduce((a, v) => a + (v - bootMean) ** 2, 0) / (bootValid - 1))
      : 0;
  bootAlphas.sort((a, b) => a - b);
  const tail = (1 - confLevel) / 2;
  const ciLow = bootValid > 0 ? Math.max(-1, Math.min(1, quantileSorted(bootAlphas, tail))) : stats.alpha;
  const ciHigh =
    bootValid > 0 ? Math.max(-1, Math.min(1, quantileSorted(bootAlphas, 1 - tail))) : stats.alpha;

  const tier: KrippendorffReliabilityTier =
    stats.alpha >= 0.8
      ? "Reliable (α ≥ 0.80)"
      : stats.alpha >= 0.667
        ? "Tentative (0.667 ≤ α < 0.80)"
        : "Insufficient (α < 0.667)";

  const percentAgreement = 1 - stats.DoNom;
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Krippendorff's α", stats.alpha.toFixed(4), `${metric}, ${tier}`],
      [`${(confLevel * 100).toFixed(0)}% Bootstrap CI`, `[${ciLow.toFixed(4)}, ${ciHigh.toFixed(4)}]`, `SE = ${bootSe.toFixed(4)}, B = ${bootValid}`],
      ["Observed Disagreement (Do)", stats.Do.toFixed(5), "Coincidence matrix"],
      ["Expected Disagreement (De)", stats.De.toFixed(5), "Marginal expectation"],
      ["Nominal % Agreement", `${(percentAgreement * 100).toFixed(1)}%`, "1 − Do(nominal)"],
      ["Pairable Subjects / Values", `${pairable.length} / ${nPairableValues}`, `${categories.length} categories, ${nRaters} raters`],
      ["Missing Cells", `${missingCells} (${missingRatePct.toFixed(1)}%)`, `${nSubjectsTotal} total subjects`],
    ],
  };

  return {
    ok: true,
    metric,
    nSubjectsTotal,
    nSubjectsPairable: pairable.length,
    nRaters,
    nCategories: categories.length,
    nPairableValues,
    missingCells,
    missingRatePct,
    observedDisagreement: stats.Do,
    expectedDisagreement: stats.De,
    alpha: stats.alpha,
    percentAgreement,
    bootValid,
    bootSe,
    ciLow,
    ciHigh,
    tier,
    tableData,
  };
}
