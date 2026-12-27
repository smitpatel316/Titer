// Ordered-Alternative Nonparametric Trend Suite: Jonckheere-Terpstra & Page's L (Roadmap S2-72).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface SuiteError {
  ok: false;
  error: string;
}

export interface OrderedGroupInput {
  name: string;
  values: number[];
}

export interface JonckheereSuccess {
  ok: true;
  k: number;
  n: number;
  jStat: number;
  jMax: number;
  muJ: number;
  varJ: number;
  z: number;
  pIncreasing: number;
  pDecreasing: number;
  pTwoSided: number;
  tauJ: number;
  groupMedians: { name: string; n: number; median: number }[];
  tableData: TableData;
}

export type JonckheereResult = JonckheereSuccess | SuiteError;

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

export function parseOrderedGroups(
  text: string,
): { ok: true; groups: OrderedGroupInput[] } | SuiteError {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 3) {
    return { ok: false, error: "Enter at least 3 ordered groups formatted as 'Name: v1, v2, ...'." };
  }
  const groups: OrderedGroupInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const colon = lines[i].indexOf(":");
    const name = colon >= 0 ? lines[i].slice(0, colon).trim() || `Group ${i + 1}` : `Group ${i + 1}`;
    const body = (colon >= 0 ? lines[i].slice(colon + 1) : lines[i]).trim();
    if (!body) {
      return { ok: false, error: `Group "${name}" has no numeric values.` };
    }
    const tokens = body.split(/[,\s;]+/);
    const values: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const v = parseStrictFinite(tokens[j]);
      if (v === null) {
        return { ok: false, error: `Group "${name}" value "${tokens[j]}" is not a valid number.` };
      }
      values.push(v);
    }
    if (values.length < 2) {
      return { ok: false, error: `Group "${name}" must have at least 2 observations.` };
    }
    groups.push({ name, values });
  }
  return { ok: true, groups };
}

export function computeJonckheereTerpstra(groups: OrderedGroupInput[]): JonckheereResult {
  if (!Array.isArray(groups) || groups.length < 3) {
    return { ok: false, error: "Jonckheere-Terpstra requires at least 3 ordered groups." };
  }
  const k = groups.length;
  const ns: number[] = [];
  const allVals: number[] = [];
  for (let i = 0; i < k; i++) {
    const vals = groups[i].values;
    if (!Array.isArray(vals) || vals.length < 2) {
      return { ok: false, error: `Group "${groups[i].name || i + 1}" requires at least 2 observations.` };
    }
    for (const v of vals) {
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Group "${groups[i].name || i + 1}" contains a non-finite value.` };
      }
      allVals.push(v);
    }
    ns.push(vals.length);
  }
  const totalN = allVals.length;

  // Pairwise Mann-Whitney counts U_ab (a < b)
  let jStat = 0;
  for (let a = 0; a < k; a++) {
    for (let b = a + 1; b < k; b++) {
      const ga = groups[a].values;
      const gb = groups[b].values;
      for (let i = 0; i < ga.length; i++) {
        for (let j = 0; j < gb.length; j++) {
          if (ga[i] < gb[j]) {
            jStat += 1;
          } else if (ga[i] === gb[j]) {
            jStat += 0.5;
          }
        }
      }
    }
  }

  const sumN2 = ns.reduce((acc, n) => acc + n * n, 0);
  const jMax = (totalN * totalN - sumN2) / 2;
  const muJ = jMax / 2;

  // Pooled tie group sizes
  const tieCounts = new Map<number, number>();
  for (const v of allVals) {
    tieCounts.set(v, (tieCounts.get(v) ?? 0) + 1);
  }
  const ts = Array.from(tieCounts.values());

  // Hollander-Wolfe-Chicken tie-corrected null variance
  const sumNTermA = ns.reduce((acc, n) => acc + n * (n - 1) * (2 * n + 5), 0);
  const sumTTermA = ts.reduce((acc, t) => acc + t * (t - 1) * (2 * t + 5), 0);
  const termA = totalN * (totalN - 1) * (2 * totalN + 5) - sumNTermA - sumTTermA;

  const sumN3 = ns.reduce((acc, n) => acc + n * (n - 1) * (n - 2), 0);
  const sumT3 = ts.reduce((acc, t) => acc + t * (t - 1) * (t - 2), 0);
  const termB = totalN >= 3 ? (sumN3 * sumT3) / (36 * totalN * (totalN - 1) * (totalN - 2)) : 0;

  const sumN2p = ns.reduce((acc, n) => acc + n * (n - 1), 0);
  const sumT2p = ts.reduce((acc, t) => acc + t * (t - 1), 0);
  const termC = (sumN2p * sumT2p) / (8 * totalN * (totalN - 1));

  const varJ = Math.max(0, termA / 72 + termB + termC);
  const z = varJ > 1e-18 ? (jStat - muJ) / Math.sqrt(varJ) : 0;
  const pIncreasing = varJ > 1e-18 ? Math.min(1, Math.max(0, 1 - normalCdf(z))) : 1;
  const pDecreasing = varJ > 1e-18 ? Math.min(1, Math.max(0, normalCdf(z))) : 1;
  const pTwoSided = varJ > 1e-18 ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z))))) : 1;
  const tauJ = jMax > 0 ? (2 * jStat) / jMax - 1 : 0;

  const groupMedians = groups.map((g) => ({
    name: g.name,
    n: g.values.length,
    median: medianOf(g.values),
  }));

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Jonckheere-Terpstra J", jStat.toFixed(1), `Max = ${jMax}, E[J] = ${muJ.toFixed(1)}`],
      ["Kendall-style τ_J", tauJ.toFixed(4), "Range [-1, +1]"],
      ["z-score (tie-corrected)", z.toFixed(3), `SE = ${Math.sqrt(varJ).toFixed(3)}`],
      ["p (increasing)", fmtP(pIncreasing), "One-sided H1: ordered increase"],
      ["p (two-sided)", fmtP(pTwoSided), `${k} groups, N = ${totalN}`],
      ...groupMedians.map((g): (string | null)[] => [g.name, g.median.toFixed(3), `Median (n=${g.n})`]),
    ],
  };

  return {
    ok: true,
    k,
    n: totalN,
    jStat,
    jMax,
    muJ,
    varJ,
    z,
    pIncreasing,
    pDecreasing,
    pTwoSided,
    tauJ,
    groupMedians,
    tableData,
  };
}

export interface PageLSuccess {
  ok: true;
  blocks: number;
  k: number;
  lStat: number;
  muL: number;
  varL: number;
  z: number;
  pIncreasing: number;
  pTwoSided: number;
  rankSums: number[];
  tableData: TableData;
}

export type PageLResult = PageLSuccess | SuiteError;

export function parseNumericMatrix(
  text: string,
): { ok: true; matrix: number[][] } | SuiteError {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 matched block rows." };
  }
  const matrix: number[][] = [];
  let cols = -1;
  for (let r = 0; r < lines.length; r++) {
    const tokens = lines[r].split(/[,\t;\s]+/);
    if (cols < 0) cols = tokens.length;
    if (cols < 3) {
      return { ok: false, error: "Page's L test requires at least 3 ordered columns." };
    }
    if (tokens.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${tokens.length}.` };
    }
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      const v = parseStrictFinite(tokens[c]);
      if (v === null) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is not a valid number.` };
      }
      row.push(v);
    }
    matrix.push(row);
  }
  return { ok: true, matrix };
}

function midranks(row: number[]): number[] {
  const k = row.length;
  const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => row[a] - row[b]);
  const ranks = new Array<number>(k).fill(0);
  let i = 0;
  while (i < k) {
    let j = i;
    while (j + 1 < k && row[order[j + 1]] === row[order[i]]) j++;
    const avgRank = 0.5 * (i + j) + 1;
    for (let m = i; m <= j; m++) {
      ranks[order[m]] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

export function computePageL(matrix: number[][]): PageLResult {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return { ok: false, error: "Page's L requires at least 2 matched blocks (rows)." };
  }
  const k = matrix[0]?.length ?? 0;
  if (k < 3) {
    return { ok: false, error: "Page's L requires at least 3 ordered treatments (columns)." };
  }
  const nBlocks = matrix.length;
  const rankSums = new Array<number>(k).fill(0);
  const meanRank = (k + 1) / 2;
  let sumSi = 0;

  for (let i = 0; i < nBlocks; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i].length !== k) {
      return { ok: false, error: `Row ${i + 1} must have exactly ${k} values.` };
    }
    for (const v of matrix[i]) {
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Row ${i + 1} contains a non-finite value.` };
      }
    }
    const r = midranks(matrix[i]);
    let sBlock = 0;
    for (let j = 0; j < k; j++) {
      rankSums[j] += r[j];
      const d = r[j] - meanRank;
      sBlock += d * d;
    }
    sumSi += sBlock;
  }

  let lStat = 0;
  for (let j = 0; j < k; j++) {
    lStat += (j + 1) * rankSums[j];
  }
  const muL = (nBlocks * k * (k + 1) * (k + 1)) / 4;
  const varL = (k * (k + 1) * sumSi) / 12;
  const z = varL > 1e-18 ? (lStat - muL) / Math.sqrt(varL) : 0;
  const pIncreasing = varL > 1e-18 ? Math.min(1, Math.max(0, 1 - normalCdf(z))) : 1;
  const pTwoSided = varL > 1e-18 ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z))))) : 1;

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Page's L", lStat.toFixed(1), `E[L] = ${muL.toFixed(1)}`],
      ["z-score (tie-adjusted)", z.toFixed(3), `SE = ${Math.sqrt(varL).toFixed(3)}`],
      ["p (increasing)", fmtP(pIncreasing), `${nBlocks} blocks × ${k} ordered cols`],
      ["p (two-sided)", fmtP(pTwoSided), "Monotonic trend test"],
      ...rankSums.map((rs, j): (string | null)[] => [`Rank Sum Tx ${j + 1}`, rs.toFixed(1), `Mean rank ${(rs / nBlocks).toFixed(2)}`]),
    ],
  };

  return { ok: true, blocks: nBlocks, k, lStat, muL, varL, z, pIncreasing, pTwoSided, rankSums, tableData };
}
