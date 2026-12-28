// Homogeneity of Variance & Exact Variance-Ratio Suite (Roadmap S2-69).
import { centralChiSquareCdf, centralFCdf, centralFQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface VarianceGroupInput {
  name: string;
  values: number[];
}

export interface GroupVarianceStats {
  name: string;
  n: number;
  mean: number;
  median: number;
  sd: number;
  variance: number;
}

export interface TwoGroupFRatio {
  ratio: number;
  df1: number;
  df2: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
}

export interface VarianceHomogeneitySuccess {
  ok: true;
  alpha: number;
  groups: GroupVarianceStats[];
  hartleyFMax: number | null;
  leveneF: number;
  leveneP: number;
  brownForsytheF: number;
  brownForsytheP: number;
  df1: number;
  df2: number;
  bartlettChi2: number | null;
  bartlettP: number | null;
  twoGroupFRatio: TwoGroupFRatio | null;
  verdict: "Homogeneous" | "Unequal variances";
  tableData: TableData;
}

export interface VarianceHomogeneityError {
  ok: false;
  error: string;
}

export type VarianceHomogeneityResult =
  | VarianceHomogeneitySuccess
  | VarianceHomogeneityError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseLabeledGroups(
  text: string,
): { ok: true; groups: VarianceGroupInput[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least 2 groups formatted as 'Name: v1, v2, ...'." };
  }
  const groups: VarianceGroupInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const colon = lines[i].indexOf(":");
    const name = colon >= 0 ? lines[i].slice(0, colon).trim() || `Group ${i + 1}` : `Group ${i + 1}`;
    const body = (colon >= 0 ? lines[i].slice(colon + 1) : lines[i]).trim();
    if (!body) {
      return { ok: false, error: `Group "${name}" has no values.` };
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

function medianOf(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length;
  return m % 2 === 1 ? s[(m - 1) / 2] : 0.5 * (s[m / 2 - 1] + s[m / 2]);
}

function oneWayAnovaF(groups: number[][]): { f: number; df1: number; df2: number; p: number } {
  const k = groups.length;
  const ns = groups.map((g) => g.length);
  const totalN = ns.reduce((a, b) => a + b, 0);
  const means = groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
  const grandMean =
    groups.reduce((acc, g) => acc + g.reduce((a, b) => a + b, 0), 0) / totalN;

  let ssBetween = 0;
  let ssWithin = 0;
  for (let i = 0; i < k; i++) {
    const d = means[i] - grandMean;
    ssBetween += ns[i] * d * d;
    for (let j = 0; j < ns[i]; j++) {
      const e = groups[i][j] - means[i];
      ssWithin += e * e;
    }
  }
  const df1 = k - 1;
  const df2 = totalN - k;
  const msBetween = ssBetween / df1;
  const msWithin = ssWithin / df2;
  if (msWithin === 0) {
    return { f: msBetween > 0 ? Infinity : 0, df1, df2, p: msBetween > 0 ? 0 : 1 };
  }
  const f = msBetween / msWithin;
  const p = Math.min(1, Math.max(0, 1 - centralFCdf(f, df1, df2)));
  return { f, df1, df2, p };
}

function fmtP(p: number): string {
  if (p < 1e-4 && p > 0) return p.toExponential(2);
  return p.toFixed(4);
}

export function computeVarianceHomogeneity(
  groupsInput: VarianceGroupInput[],
  alpha = 0.05,
): VarianceHomogeneityResult {
  if (!Array.isArray(groupsInput) || groupsInput.length < 2) {
    return { ok: false, error: "Provide at least 2 groups." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  const groups: GroupVarianceStats[] = [];
  for (let i = 0; i < groupsInput.length; i++) {
    const g = groupsInput[i];
    if (!Array.isArray(g.values) || g.values.length < 2) {
      return { ok: false, error: `Group "${g.name || i + 1}" requires at least 2 values.` };
    }
    for (const v of g.values) {
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Group "${g.name || i + 1}" contains a non-finite value.` };
      }
    }
    const n = g.values.length;
    const mean = g.values.reduce((a, b) => a + b, 0) / n;
    const median = medianOf(g.values);
    const ss = g.values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0);
    const variance = ss / (n - 1);
    groups.push({ name: g.name || `Group ${i + 1}`, n, mean, median, sd: Math.sqrt(variance), variance });
  }

  const maxVar = Math.max(...groups.map((g) => g.variance));
  const minVar = Math.min(...groups.map((g) => g.variance));
  if (maxVar === 0) {
    return { ok: false, error: "All groups have zero variance; homogeneity tests are undefined." };
  }

  const hartleyFMax = minVar > 0 ? maxVar / minVar : null;

  const levZ = groupsInput.map((g, idx) => g.values.map((v) => Math.abs(v - groups[idx].mean)));
  const bfZ = groupsInput.map((g, idx) => g.values.map((v) => Math.abs(v - groups[idx].median)));
  const lev = oneWayAnovaF(levZ);
  const bf = oneWayAnovaF(bfZ);

  const k = groups.length;
  const totalN = groups.reduce((acc, g) => acc + g.n, 0);
  const dfTotal = totalN - k;

  let bartlettChi2: number | null = null;
  let bartlettP: number | null = null;
  if (groups.every((g) => g.variance > 0)) {
    const sp2 =
      groups.reduce((acc, g) => acc + (g.n - 1) * g.variance, 0) / dfTotal;
    const sumLog = groups.reduce((acc, g) => acc + (g.n - 1) * Math.log(g.variance), 0);
    const sumInvDf = groups.reduce((acc, g) => acc + 1 / (g.n - 1), 0);
    const corr = 1 + (1 / (3 * (k - 1))) * (sumInvDf - 1 / dfTotal);
    bartlettChi2 = Math.max(0, (dfTotal * Math.log(sp2) - sumLog) / corr);
    bartlettP = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(bartlettChi2, k - 1)));
  }

  let twoGroupFRatio: TwoGroupFRatio | null = null;
  if (k === 2 && groups[0].variance > 0 && groups[1].variance > 0) {
    const ratio = groups[0].variance / groups[1].variance;
    const df1 = groups[0].n - 1;
    const df2 = groups[1].n - 1;
    const cdf = centralFCdf(ratio, df1, df2);
    const pValue = Math.min(1, Math.max(0, 2 * Math.min(cdf, 1 - cdf)));
    const ciLow = ratio / centralFQuantile(1 - alpha / 2, df1, df2);
    const ciHigh = ratio * centralFQuantile(1 - alpha / 2, df2, df1);
    twoGroupFRatio = { ratio, df1, df2, pValue, ciLow, ciHigh };
  }

  const verdict: VarianceHomogeneitySuccess["verdict"] =
    bf.p < alpha ? "Unequal variances" : "Homogeneous";

  const rows: (string | null)[][] = [
    ["Brown-Forsythe (median)", Number.isFinite(bf.f) ? bf.f.toFixed(3) : "∞", `${bf.df1}, ${bf.df2}`, fmtP(bf.p), verdict],
    ["Levene (mean)", Number.isFinite(lev.f) ? lev.f.toFixed(3) : "∞", `${lev.df1}, ${lev.df2}`, fmtP(lev.p), lev.p < alpha ? "Unequal" : "Homogeneous"],
    [
      "Bartlett χ²",
      bartlettChi2 !== null ? bartlettChi2.toFixed(3) : "—",
      `${k - 1}`,
      bartlettP !== null ? fmtP(bartlettP) : "—",
      "Sensitive to non-normality",
    ],
    ["Hartley F_max", hartleyFMax !== null ? hartleyFMax.toFixed(2) : "∞", `k=${k}`, "—", "Max/min variance ratio"],
  ];
  if (twoGroupFRatio) {
    rows.push([
      "Exact 2-Group F Ratio",
      twoGroupFRatio.ratio.toFixed(3),
      `${twoGroupFRatio.df1}, ${twoGroupFRatio.df2}`,
      fmtP(twoGroupFRatio.pValue),
      `CI [${twoGroupFRatio.ciLow.toFixed(3)}, ${twoGroupFRatio.ciHigh.toFixed(3)}]`,
    ]);
  }
  for (const g of groups) {
    rows.push([g.name, `SD ${g.sd.toFixed(3)}`, `n=${g.n}`, `Var ${g.variance.toFixed(3)}`, `Mean ${g.mean.toFixed(2)}`]);
  }

  const tableData: TableData = {
    columns: ["Test / Group", "Statistic", "df", "p-value", "Notes"],
    rows,
  };

  return {
    ok: true,
    alpha,
    groups,
    hartleyFMax,
    leveneF: lev.f,
    leveneP: lev.p,
    brownForsytheF: bf.f,
    brownForsytheP: bf.p,
    df1: bf.df1,
    df2: bf.df2,
    bartlettChi2,
    bartlettP,
    twoGroupFRatio,
    verdict,
    tableData,
  };
}
