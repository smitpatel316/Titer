// Tukey-Kramer Studentized Range HSD & Scheffé Linear Contrasts (Roadmap S2-157).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface GroupSeries {
  name: string;
  values: number[];
}

export type GroupParseResult =
  | { ok: true; groups: GroupSeries[] }
  | { ok: false; error: string };

export function parseTukeyGroupsText(text: string): GroupParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter at least 2 groups (Name: v1, v2, ...)." };
  }
  const groups: GroupSeries[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const colonIdx = line.indexOf(":");
    let name: string;
    let body: string;
    if (colonIdx >= 0) {
      name = line.slice(0, colonIdx).trim();
      body = line.slice(colonIdx + 1).trim();
    } else {
      const parts = line.split(/[,\t;]+/).map((p) => p.trim());
      if (parts.length < 3) {
        return { ok: false, error: `Row ${i + 1}: expected "Group: v1, v2, ..." or "Group, v1, v2, ...".` };
      }
      if (/^(nan|inf(inity)?)$/i.test(parts[0])) {
        return { ok: false, error: `Row ${i + 1}: invalid group token "${parts[0]}".` };
      }
      const tailAllNum = parts.slice(1).every((t) => parseStrictFinite(t) !== null);
      if (i === 0 && !tailAllNum && !/^-?\d/.test(parts[0])) continue;
      name = parts[0];
      body = parts.slice(1).join(",");
    }
    const tokens = body.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length < 2) {
      return { ok: false, error: `Group "${name || i + 1}" needs at least 2 numeric values.` };
    }
    const values: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const v = parseStrictFinite(tokens[j]);
      if (v === null) {
        return { ok: false, error: `Group "${name || i + 1}", value ${j + 1} ("${tokens[j]}") is not finite.` };
      }
      values.push(v);
    }
    groups.push({ name: name || `G${groups.length + 1}`, values });
  }
  if (groups.length < 2) return { ok: false, error: "At least 2 groups are required." };
  return { ok: true, groups };
}

function logGamma(z: number): number {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  let x = 0.99999999999980993;
  const zm = z - 1;
  for (let i = 0; i < p.length; i++) x += p[i] / (zm + i + 1);
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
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
const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

function buildGaussLegendre(n: number): { x: number[]; w: number[] } {
  const x = new Array<number>(n);
  const w = new Array<number>(n);
  const m = (n + 1) >> 1;
  for (let i = 0; i < m; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let pp = 0;
    for (let it = 0; it < 20; it++) {
      let p1 = 1;
      let p2 = 0;
      for (let j = 1; j <= n; j++) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j;
      }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const dz = p1 / pp;
      z -= dz;
      if (Math.abs(dz) < 1e-14) break;
    }
    x[i] = -z;
    x[n - 1 - i] = z;
    const wi = 2 / ((1 - z * z) * pp * pp);
    w[i] = wi;
    w[n - 1 - i] = wi;
  }
  return { x, w };
}

const GL_32 = buildGaussLegendre(32);

function studentizedRangeCdf(q: number, k: number, df: number): number {
  if (q <= 0) return 0;
  const halfDf = df / 2;
  const logConst = Math.log(2) + halfDf * Math.log(halfDf) - logGamma(halfDf);
  const sMode = df > 1 ? Math.sqrt((df - 1) / df) : 0.2;
  const sigmaS = 1 / Math.sqrt(2 * df);
  const sLo = Math.max(1e-6, df <= 4 ? 1e-6 : sMode - 8 * sigmaS);
  const sHi = df <= 4 ? 8 : sMode + 9 * sigmaS;
  const sMid = 0.5 * (sLo + sHi);
  const sHalf = 0.5 * (sHi - sLo);

  const zLo = -8;
  const zHi = 6;
  const zMid = 0.5 * (zLo + zHi);
  const zHalf = 0.5 * (zHi - zLo);

  let outer = 0;
  for (let i = 0; i < GL_32.x.length; i++) {
    const s = sMid + sHalf * GL_32.x[i];
    const pdfS = Math.exp(logConst + (df - 1) * Math.log(s) - halfDf * s * s);
    if (pdfS < 1e-16) continue;
    const qs = q * s;
    let inner = 0;
    for (let j = 0; j < GL_32.x.length; j++) {
      const z = zMid + zHalf * GL_32.x[j];
      const phiZ = INV_SQRT_2PI * Math.exp(-0.5 * z * z);
      const diff = Math.max(0, normCdf(z + qs) - normCdf(z));
      inner += GL_32.w[j] * phiZ * Math.pow(diff, k - 1);
    }
    outer += GL_32.w[i] * pdfS * (k * inner * zHalf);
  }
  return Math.max(0, Math.min(1, outer * sHalf));
}

function studentizedRangeCritical(alpha: number, k: number, df: number): number {
  const target = 1 - alpha;
  let lo = 0;
  let hi = 8;
  while (studentizedRangeCdf(hi, k, df) < target && hi < 80) hi *= 1.5;
  for (let it = 0; it < 50; it++) {
    const mid = 0.5 * (lo + hi);
    if (studentizedRangeCdf(mid, k, df) < target) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-6) break;
  }
  return 0.5 * (lo + hi);
}

function betacf(a: number, b: number, x: number): number {
  const maxIt = 200;
  const eps = 1e-12;
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIt; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regIncBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function fUpperPValue(fStat: number, df1: number, df2: number): number {
  if (fStat <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return regIncBeta(df2 / 2, df1 / 2, x);
}

function fCritical(alpha: number, df1: number, df2: number): number {
  let lo = 0;
  let hi = 10;
  while (fUpperPValue(hi, df1, df2) > alpha && hi < 1e6) hi *= 2;
  for (let it = 0; it < 60; it++) {
    const mid = 0.5 * (lo + hi);
    if (fUpperPValue(mid, df1, df2) > alpha) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-7) break;
  }
  return 0.5 * (lo + hi);
}

function summarizeGroups(groups: GroupSeries[]) {
  if (!Array.isArray(groups) || groups.length < 2) {
    return { ok: false as const, error: "At least 2 groups are required." };
  }
  const means: number[] = [];
  const ns: number[] = [];
  let ssWithin = 0;
  let totalN = 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (!g || !Array.isArray(g.values) || g.values.length < 2 || !g.values.every(Number.isFinite)) {
      return { ok: false as const, error: `Group ${i + 1} must contain >= 2 finite numbers.` };
    }
    const n = g.values.length;
    const m = g.values.reduce((a, b) => a + b, 0) / n;
    for (const v of g.values) ssWithin += (v - m) ** 2;
    means.push(m);
    ns.push(n);
    totalN += n;
  }
  const df = totalN - groups.length;
  const mse = ssWithin / df;
  if (!(mse > 0)) return { ok: false as const, error: "Within-group MSE must be > 0." };
  return { ok: true as const, means, ns, df, mse, k: groups.length };
}

export type TukeyKramerResult =
  | {
      ok: true;
      alpha: number;
      df: number;
      mse: number;
      qCritical: number;
      pairs: { a: string; b: string; diff: number; qStat: number; ciLow: number; ciHigh: number; adjPValue: number; significant: boolean }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTukeyKramerHsd(input: { groups: GroupSeries[]; alpha?: number }): TukeyKramerResult {
  const { groups, alpha = 0.05 } = input;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must lie in (0, 0.5)." };
  }
  const sum = summarizeGroups(groups);
  if (!sum.ok) return sum;
  const { means, ns, df, mse, k } = sum;
  const qCritical = studentizedRangeCritical(alpha, k, df);
  const pairs = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const diff = means[i] - means[j];
      const se = Math.sqrt((mse / 2) * (1 / ns[i] + 1 / ns[j]));
      const qStat = Math.abs(diff) / se;
      const halfWidth = qCritical * se;
      const adjPValue = Math.max(0, Math.min(1, 1 - studentizedRangeCdf(qStat, k, df)));
      pairs.push({
        a: groups[i].name || `G${i + 1}`,
        b: groups[j].name || `G${j + 1}`,
        diff,
        qStat,
        ciLow: diff - halfWidth,
        ciHigh: diff + halfWidth,
        adjPValue,
        significant: adjPValue < alpha,
      });
    }
  }
  return {
    ok: true,
    alpha,
    df,
    mse,
    qCritical,
    pairs,
    tableData: {
      columns: ["Pair", "Diff", "q", "CI Low", "CI High", "Adj p", "Sig"],
      rows: pairs.map((p) => [
        `${p.a} − ${p.b}`,
        p.diff.toFixed(4),
        p.qStat.toFixed(3),
        p.ciLow.toFixed(4),
        p.ciHigh.toFixed(4),
        p.adjPValue < 0.0001 ? "<0.0001" : p.adjPValue.toFixed(4),
        p.significant ? "Yes" : "No",
      ]),
    },
  };
}

export type ScheffeContrastResult =
  | {
      ok: true;
      alpha: number;
      df1: number;
      df2: number;
      estimate: number;
      se: number;
      fStat: number;
      fCrit: number;
      ciLow: number;
      ciHigh: number;
      pValue: number;
      significant: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeScheffeContrast(input: {
  groups: GroupSeries[];
  weights: number[];
  alpha?: number;
}): ScheffeContrastResult {
  const { groups, weights, alpha = 0.05 } = input;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must lie in (0, 0.5)." };
  }
  const sum = summarizeGroups(groups);
  if (!sum.ok) return sum;
  const { means, ns, df, mse, k } = sum;
  if (!Array.isArray(weights) || weights.length !== k || !weights.every(Number.isFinite)) {
    return { ok: false, error: `weights must be an array of ${k} finite numbers.` };
  }
  const wSum = weights.reduce((a, b) => a + b, 0);
  if (Math.abs(wSum) > 1e-6 * weights.reduce((a, b) => a + Math.abs(b), 0)) {
    return { ok: false, error: `Contrast weights must sum to 0 (got ${wSum.toFixed(4)}).` };
  }
  const wNorm = weights.reduce((a, b) => a + b * b, 0);
  if (!(wNorm > 0)) return { ok: false, error: "At least one contrast weight must be non-zero." };

  const estimate = weights.reduce((a, c, i) => a + c * means[i], 0);
  const se = Math.sqrt(mse * weights.reduce((a, c, i) => a + (c * c) / ns[i], 0));
  const df1 = k - 1;
  const df2 = df;
  const fStat = (estimate * estimate) / (df1 * se * se);
  const fCrit = fCritical(alpha, df1, df2);
  const halfWidth = Math.sqrt(df1 * fCrit) * se;
  const pValue = fUpperPValue(fStat, df1, df2);

  return {
    ok: true,
    alpha,
    df1,
    df2,
    estimate,
    se,
    fStat,
    fCrit,
    ciLow: estimate - halfWidth,
    ciHigh: estimate + halfWidth,
    pValue,
    significant: pValue < alpha,
    tableData: {
      columns: ["Metric", "Value", "Detail"],
      rows: [
        ["Contrast Estimate (L)", estimate.toFixed(4), `SE = ${se.toFixed(4)}`],
        ["Scheffé F", fStat.toFixed(3), `df = (${df1}, ${df2}), F_crit = ${fCrit.toFixed(3)}`],
        [`Simultaneous ${((1 - alpha) * 100).toFixed(0)}% CI`, `[${(estimate - halfWidth).toFixed(4)}, ${(estimate + halfWidth).toFixed(4)}]`, `α = ${alpha}`],
        ["Adjusted p-value", pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4), pValue < alpha ? "Significant" : "Not significant"],
      ],
    },
  };
}
