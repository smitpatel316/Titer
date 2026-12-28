// MANOVA Wilks' Lambda / Pillai's Trace Rao F-Approximation & Multivariate Power (Roadmap S2-178).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseEigenvaluesText(text: string): Result<{ eigenvalues: number[] }> {
  const tokens = text.split(/[,\s;]+/).map((t) => t.trim()).filter(Boolean);
  const eigenvalues: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null || v < 0) return { ok: false, error: `Invalid eigenvalue "${tok}": must be finite and >= 0.` };
    eigenvalues.push(v);
  }
  if (eigenvalues.length === 0) return { ok: false, error: "Provide at least 1 non-negative eigenvalue." };
  return { ok: true, eigenvalues };
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function fCdf(f: number, df1: number, df2: number): number {
  if (f <= 0) return 0;
  const x = (df1 * f) / (df1 * f + df2);
  return Math.min(1, Math.max(0, betaInc(x, df1 / 2, df2 / 2)));
}

function fInv(p: number, df1: number, df2: number): number {
  let lo = 0;
  let hi = 2;
  while (fCdf(hi, df1, df2) < p && hi < 1e6) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (fCdf(mid, df1, df2) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export interface ManovaStatsResult {
  wilksLambda: number;
  pillaiTrace: number;
  hotellingLawley: number;
  royMaxRoot: number;
  raoF: number;
  df1: number;
  df2: number;
  pValue: number;
  partialEta2: number;
  tableData: TableData;
}

export function computeManovaWilksPillai(input: {
  eigenvalues: number[];
  pOutcomes: number;
  gGroups: number;
  totalN: number;
}): Result<ManovaStatsResult> {
  const { eigenvalues, pOutcomes, gGroups, totalN } = input ?? {};
  if (!Array.isArray(eigenvalues) || eigenvalues.length === 0 || !eigenvalues.every((v) => Number.isFinite(v) && v >= 0)) {
    return { ok: false, error: "eigenvalues must be a non-empty array of finite numbers >= 0." };
  }
  if (!eigenvalues.some((v) => v > 0)) return { ok: false, error: "At least one eigenvalue must be > 0." };
  if (!Number.isInteger(pOutcomes) || pOutcomes < 1 || !Number.isInteger(gGroups) || gGroups < 2 || !Number.isInteger(totalN) || totalN <= gGroups + pOutcomes) {
    return { ok: false, error: "Require integers pOutcomes>=1, gGroups>=2, and totalN > gGroups + pOutcomes." };
  }
  if (eigenvalues.length > Math.min(pOutcomes, gGroups - 1))
    return { ok: false, error: `At most s=min(p, g-1)=${Math.min(pOutcomes, gGroups - 1)} eigenvalues can be non-zero for these dimensions.` };
  const dfH = gGroups - 1;
  const dfE = totalN - gGroups;
  const s = Math.min(pOutcomes, dfH);

  let wilksLambda = 1;
  let pillaiTrace = 0;
  let hotellingLawley = 0;
  let royMaxRoot = 0;
  for (const lam of eigenvalues) {
    wilksLambda *= 1 / (1 + lam);
    pillaiTrace += lam / (1 + lam);
    hotellingLawley += lam;
    if (lam > royMaxRoot) royMaxRoot = lam;
  }
  // Rao's F approximation for Wilks' Lambda
  const p2 = pOutcomes * pOutcomes;
  const q2 = dfH * dfH;
  const t = p2 + q2 - 5 > 0 ? Math.sqrt((p2 * q2 - 4) / (p2 + q2 - 5)) : 1;
  const w = dfE + dfH - 0.5 * (pOutcomes + dfH + 1);
  const df1 = pOutcomes * dfH;
  const df2 = w * t - 0.5 * (df1 - 2);
  const y = Math.pow(wilksLambda, 1 / t);
  const raoF = ((1 - y) / y) * (df2 / df1);
  const pValue = Math.min(1, Math.max(0, 1 - fCdf(raoF, df1, df2)));
  const partialEta2 = 1 - Math.pow(wilksLambda, 1 / s);

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Wilks' Λ", wilksLambda.toFixed(4), `η²_p = ${partialEta2.toFixed(4)}`],
      ["Pillai's V", pillaiTrace.toFixed(4), `s = ${s}`],
      ["Hotelling–Lawley U", hotellingLawley.toFixed(4), "Σ λ_i"],
      ["Roy's largest root θ", royMaxRoot.toFixed(4), "max λ_i"],
      ["Rao's F", raoF.toFixed(3), `df=(${df1}, ${df2.toFixed(1)}), p=${pValue < 0.0001 ? "<0.0001" : pValue.toFixed(4)}`],
    ],
  };
  return { ok: true, wilksLambda, pillaiTrace, hotellingLawley, royMaxRoot, raoF, df1, df2, pValue, partialEta2, tableData };
}

export interface ManovaPowerResult {
  power: number;
  nPerGroup80: number | null;
  f2Effect: number;
  noncentrality: number;
  tableData: TableData;
}

export function computeManovaPower(input: {
  pOutcomes: number;
  gGroups: number;
  pillaiV: number;
  nPerGroup: number;
  alpha?: number;
}): Result<ManovaPowerResult> {
  const { pOutcomes, gGroups, pillaiV, nPerGroup, alpha = 0.05 } = input ?? {};
  if (!Number.isInteger(pOutcomes) || pOutcomes < 1 || !Number.isInteger(gGroups) || gGroups < 2) {
    return { ok: false, error: "Require integers pOutcomes >= 1 and gGroups >= 2." };
  }
  const s = Math.min(pOutcomes, gGroups - 1);
  if (!Number.isFinite(pillaiV) || pillaiV <= 0 || pillaiV >= s) {
    return { ok: false, error: `pillaiV must be strictly in (0, s=${s}).` };
  }
  if (!Number.isInteger(nPerGroup) || nPerGroup < 3) return { ok: false, error: "nPerGroup must be an integer >= 3." };
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return { ok: false, error: "alpha must be in (0, 0.5)." };

  const f2Effect = pillaiV / (s - pillaiV);
  const powerAt = (nGrp: number) => {
    const df1 = pOutcomes * (gGroups - 1);
    const df2 = s * (gGroups * nGrp - gGroups - pOutcomes + s);
    if (df2 <= 1) return 0;
    const lam = f2Effect * s * gGroups * nGrp;
    const fCrit = fInv(1 - alpha, df1, df2);
    // Patnaik (1949) central-F approximation for noncentral F(df1, df2, lam)
    const c = (df1 + 2 * lam) / (df1 + lam);
    const df1Star = ((df1 + lam) ** 2) / (df1 + 2 * lam);
    return Math.min(1, Math.max(0, 1 - fCdf((df1 * fCrit) / (c * df1Star), df1Star, df2)));
  };
  const power = powerAt(nPerGroup);
  const noncentrality = f2Effect * s * gGroups * nPerGroup;
  let nPerGroup80: number | null = null;
  for (let ng = 3; ng <= 500; ng++) {
    if (powerAt(ng) >= 0.8) {
      nPerGroup80 = ng;
      break;
    }
  }
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Effect size f²(V)", f2Effect.toFixed(4)],
      ["Noncentrality λ", noncentrality.toFixed(2)],
      [`Power (n=${nPerGroup}/grp)`, `${(power * 100).toFixed(1)}%`],
      ["n / group for 80% power", nPerGroup80 === null ? ">500" : String(nPerGroup80)],
    ],
  };
  return { ok: true, power, nPerGroup80, f2Effect, noncentrality, tableData };
}
