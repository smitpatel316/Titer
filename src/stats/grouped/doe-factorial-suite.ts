// DoE 2^2 & 2^3 Full Factorial Effects, Pareto Ranking & Curvature Analyzer (Roadmap S2-76).
import { centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface DoeRun {
  levels: number[];
  response: number;
}

export interface DoeTermRow {
  term: string;
  mask: number;
  effect: number;
  coef: number;
  se: number | null;
  tStat: number | null;
  pValue: number | null;
  significant: boolean;
}

export interface DoeFactorialSuccess {
  ok: true;
  k: 2 | 3;
  nRuns: number;
  nCorners: number;
  nCenter: number;
  dfPureError: number;
  pureErrorVariance: number | null;
  lenthPse: number | null;
  grandMeanCorners: number;
  curvature: number | null;
  pCurvature: number | null;
  terms: DoeTermRow[];
  topTerm: string;
  tableData: TableData;
}

export interface DoeFactorialError {
  ok: false;
  error: string;
}

export type DoeFactorialResult = DoeFactorialSuccess | DoeFactorialError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function medianOf(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length;
  return m % 2 === 1 ? s[(m - 1) / 2] : 0.5 * (s[m / 2 - 1] + s[m / 2]);
}

export function parseDoeRuns(
  text: string,
): { ok: true; runs: DoeRun[]; factorNames: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 factorial runs (levels -1/0/+1, response)." };
  }

  let start = 0;
  let factorNames: string[] = [];
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 3 && first.length !== 4) {
      return { ok: false, error: "Header must have 2 or 3 factors plus response (3 or 4 columns)." };
    }
    factorNames = first.slice(0, first.length - 1).map((h, i) => h || String.fromCharCode(65 + i));
    start = 1;
  }

  const dataLines = lines.slice(start);
  const runs: DoeRun[] = [];
  let cols = -1;
  for (let r = 0; r < dataLines.length; r++) {
    const tokens = dataLines[r].split(/[,\t;\s]+/);
    if (cols < 0) cols = tokens.length;
    if (cols !== 3 && cols !== 4) {
      return { ok: false, error: "Rows must have 3 columns (2² + Y) or 4 columns (2³ + Y)." };
    }
    if (tokens.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${tokens.length}.` };
    }
    const vals: number[] = [];
    for (let c = 0; c < cols; c++) {
      const v = parseStrictFinite(tokens[c]);
      if (v === null) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is not a valid number.` };
      }
      vals.push(v);
    }
    const levels = vals.slice(0, cols - 1);
    const isCenter = levels.every((lv) => lv === 0);
    const isCorner = levels.every((lv) => lv === -1 || lv === 1);
    if (!isCenter && !isCorner) {
      return {
        ok: false,
        error: `Row ${r + 1} must be a corner (all levels ±1) or center point (all levels 0).`,
      };
    }
    runs.push({ levels, response: vals[cols - 1] });
  }
  const k = cols - 1;
  if (start === 1 && factorNames.length !== k) {
    return { ok: false, error: `Header has ${factorNames.length + 1} columns but data rows have ${cols}.` };
  }
  if (factorNames.length !== k) {
    factorNames = Array.from({ length: k }, (_, i) => String.fromCharCode(65 + i));
  }
  return { ok: true, runs, factorNames };
}

export function analyzeDoeFactorial(input: {
  runs: DoeRun[];
  factorNames?: string[];
  alpha?: number;
}): DoeFactorialResult {
  const { runs, alpha = 0.05 } = input;
  if (!Array.isArray(runs) || runs.length < 4) {
    return { ok: false, error: "Provide at least 4 factorial runs." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  const kRaw = runs[0].levels.length;
  if (kRaw !== 2 && kRaw !== 3) {
    return { ok: false, error: "Only 2² (k=2) and 2³ (k=3) full factorial designs are supported." };
  }
  const k: 2 | 3 = kRaw;
  const factorNames =
    input.factorNames && input.factorNames.length === k
      ? input.factorNames
      : Array.from({ length: k }, (_, i) => String.fromCharCode(65 + i));

  const nCornerTypes = 1 << k;
  const cornerBuckets: number[][] = Array.from({ length: nCornerTypes }, () => []);
  const centerVals: number[] = [];

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (!Array.isArray(run.levels) || run.levels.length !== k || !Number.isFinite(run.response)) {
      return { ok: false, error: `Invalid run at row ${i + 1}.` };
    }
    const isCenter = run.levels.every((lv) => lv === 0);
    const isCorner = run.levels.every((lv) => lv === -1 || lv === 1);
    if (!isCenter && !isCorner) {
      return {
        ok: false,
        error: `Row ${i + 1} must be a corner (all levels ±1) or center point (all levels 0).`,
      };
    }
    if (isCenter) {
      centerVals.push(run.response);
    } else {
      let idx = 0;
      for (let b = 0; b < k; b++) {
        if (run.levels[b] === 1) idx |= 1 << b;
      }
      cornerBuckets[idx].push(run.response);
    }
  }

  for (let c = 0; c < nCornerTypes; c++) {
    if (cornerBuckets[c].length === 0) {
      return { ok: false, error: `Missing factorial corner #${c + 1}; all ${nCornerTypes} corners are required.` };
    }
  }

  const cornerMeans = cornerBuckets.map((b) => b.reduce((a, v) => a + v, 0) / b.length);
  const cornerCounts = cornerBuckets.map((b) => b.length);
  const nCorners = cornerCounts.reduce((a, b) => a + b, 0);
  const nCenter = centerVals.length;
  const sumInvNc = cornerCounts.reduce((acc, nc) => acc + 1 / nc, 0);

  let ssPe = 0;
  let dfPe = 0;
  for (let c = 0; c < nCornerTypes; c++) {
    if (cornerBuckets[c].length > 1) {
      const m = cornerMeans[c];
      ssPe += cornerBuckets[c].reduce((acc, v) => acc + (v - m) ** 2, 0);
      dfPe += cornerBuckets[c].length - 1;
    }
  }
  const meanCenter = nCenter > 0 ? centerVals.reduce((a, b) => a + b, 0) / nCenter : null;
  if (nCenter > 1 && meanCenter !== null) {
    ssPe += centerVals.reduce((acc, v) => acc + (v - meanCenter) ** 2, 0);
    dfPe += nCenter - 1;
  }

  const pureErrorVariance = dfPe >= 1 ? ssPe / dfPe : null;
  const grandMeanCorners = cornerMeans.reduce((a, b) => a + b, 0) / nCornerTypes;

  // Build all 2^k - 1 factorial effect terms
  const rawTerms: { term: string; mask: number; effect: number; coef: number }[] = [];
  for (let mask = 1; mask < nCornerTypes; mask++) {
    const parts: string[] = [];
    for (let b = 0; b < k; b++) {
      if ((mask & (1 << b)) !== 0) parts.push(factorNames[b]);
    }
    let plusSum = 0;
    let minusSum = 0;
    for (let c = 0; c < nCornerTypes; c++) {
      let sign = 1;
      for (let b = 0; b < k; b++) {
        if ((mask & (1 << b)) !== 0 && (c & (1 << b)) === 0) sign *= -1;
      }
      if (sign > 0) plusSum += cornerMeans[c];
      else minusSum += cornerMeans[c];
    }
    const half = nCornerTypes / 2;
    const effect = plusSum / half - minusSum / half;
    rawTerms.push({ term: parts.join("×"), mask, effect, coef: effect / 2 });
  }

  // Lenth (1989) PSE for unreplicated designs
  let lenthPse: number | null = null;
  if (dfPe === 0) {
    const absEffs = rawTerms.map((t) => Math.abs(t.effect));
    const s0 = 1.5 * medianOf(absEffs);
    const trimmed = absEffs.filter((e) => e <= 2.5 * s0);
    lenthPse = trimmed.length > 0 ? 1.5 * medianOf(trimmed) : s0;
  }

  const seEffPe =
    pureErrorVariance !== null
      ? Math.sqrt((4 / (nCornerTypes * nCornerTypes)) * pureErrorVariance * sumInvNc)
      : null;

  const terms: DoeTermRow[] = rawTerms
    .map((t) => {
      if (seEffPe !== null) {
        const tStat =
          seEffPe > 0
            ? t.effect / seEffPe
            : t.effect !== 0
              ? Math.sign(t.effect) * 1e12
              : 0;
        const pValue =
          seEffPe > 0
            ? Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tStat), dfPe))))
            : t.effect !== 0
              ? 0
              : 1;
        return {
          ...t,
          se: seEffPe,
          tStat,
          pValue,
          significant: pValue < alpha,
        };
      }
      // Lenth margin of error: ME = t_{1-alpha/2, m/3} * PSE, where m is
      // the number of effects. A flat 2.5*PSE is far too liberal for the
      // small m of 2^2 / 2^3 designs (m = 3 or 7).
      // PSE = 0 (at least half the effects exactly 0) gives ME = 0, so any
      // nonzero effect exceeds it; only a null PSE (pure-error path) is n/a.
      const lenthMe =
        lenthPse !== null
          ? centralTQuantile(1 - alpha / 2, rawTerms.length / 3) * lenthPse
          : null;
      return {
        ...t,
        se: lenthPse,
        tStat: null,
        pValue: null,
        significant: lenthMe !== null ? Math.abs(t.effect) > lenthMe : false,
      };
    })
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));

  const curvature = meanCenter !== null ? meanCenter - grandMeanCorners : null;
  let pCurvature: number | null = null;
  if (curvature !== null && pureErrorVariance !== null && nCenter > 0) {
    const seCurv = Math.sqrt(
      pureErrorVariance * (1 / nCenter + sumInvNc / (nCornerTypes * nCornerTypes)),
    );
    if (seCurv > 0) {
      const tCurv = curvature / seCurv;
      pCurvature = Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tCurv), dfPe))));
    } else {
      pCurvature = curvature !== 0 ? 0 : 1;
    }
  }

  const fmtP = (p: number | null) =>
    p === null ? "—" : p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4);
  const rows: (string | null)[][] = terms.map((t) => [
    t.term,
    t.effect.toFixed(3),
    t.coef.toFixed(3),
    t.se !== null ? t.se.toFixed(3) : "—",
    fmtP(t.pValue),
    t.significant ? "Yes" : "No",
  ]);
  if (curvature !== null) {
    rows.push([
      "Curvature (Center − Corners)",
      curvature.toFixed(3),
      "—",
      "—",
      fmtP(pCurvature),
      pCurvature !== null && pCurvature < alpha ? "Yes" : "No",
    ]);
  }

  return {
    ok: true,
    k,
    nRuns: runs.length,
    nCorners,
    nCenter,
    dfPureError: dfPe,
    pureErrorVariance,
    lenthPse,
    grandMeanCorners,
    curvature,
    pCurvature,
    terms,
    topTerm: terms[0].term,
    tableData: {
      columns: ["Term", "Effect", "Coef", "SE", "p-value", "Significant"],
      rows,
    },
  };
}
