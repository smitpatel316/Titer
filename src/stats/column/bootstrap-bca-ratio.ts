// Two-Sample BCa Bootstrap Ratio CI with Leave-One-Out Jackknife Acceleration & Fieller CI (Roadmap S2-168).
import type { TableData } from "../../store/types";

export type RatioStat = "mean-ratio" | "gmr" | "median-ratio";
export type Result<T> = { ok: true } & T | { ok: false; error: string };
const VALID_STATS: readonly RatioStat[] = ["mean-ratio", "gmr", "median-ratio"];

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-0.5 * z * z);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return z >= 0 ? 1 - p : p;
}

function normInv(p: number): number {
  const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (pc < pLow) {
    const q = Math.sqrt(-2 * Math.log(pc));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (pc > 1 - pLow) {
    const q = Math.sqrt(-2 * Math.log(1 - pc));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = pc - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function mean(xs: number[]): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}

function median(xs: number[]): number {
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

function geoMean(xs: number[]): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += Math.log(xs[i]);
  return Math.exp(s / xs.length);
}

function quantile(sorted: number[], p: number): number {
  const clamped = Math.min(1, Math.max(0, p));
  const idx = clamped * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
}

export function parseTwoGroupRatioText(text: string): Result<{ control: number[]; treated: number[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) {
    return { ok: false, error: "Provide exactly 2 lines: line 1 = control values, line 2 = treated values." };
  }
  const parseLine = (line: string, name: string): Result<{ values: number[] }> => {
    const cleaned = line.includes(":") ? line.slice(line.indexOf(":") + 1) : line;
    const tokens = cleaned.split(/[,\t;\s]+/).map((t) => t.trim()).filter(Boolean);
    const values: number[] = [];
    for (const tok of tokens) {
      const v = parseStrictFinite(tok);
      if (v === null) return { ok: false, error: `${name}: invalid numeric token "${tok}".` };
      values.push(v);
    }
    if (values.length < 3) return { ok: false, error: `${name}: need at least 3 finite values.` };
    return { ok: true, values };
  };
  const c = parseLine(lines[0], "Control");
  if (!c.ok) return c;
  const t = parseLine(lines[1], "Treated");
  if (!t.ok) return t;
  return { ok: true, control: c.values, treated: t.values };
}

export interface BootstrapBcaRatioResult {
  stat: RatioStat;
  thetaHat: number;
  z0: number;
  acceleration: number;
  bcaLo: number;
  bcaHi: number;
  pctLo: number;
  pctHi: number;
  fiellerLo: number | null;
  fiellerHi: number | null;
  nBoot: number;
  seed: number;
  tableData: TableData;
}

export function computeBootstrapBcaRatio(input: {
  control: number[];
  treated: number[];
  stat?: string;
  nBoot?: number;
  seed?: number;
  alpha?: number;
}): Result<BootstrapBcaRatioResult> {
  const { control, treated, stat = "mean-ratio", nBoot = 2000, seed = 42, alpha = 0.05 } = input ?? {};
  if (!VALID_STATS.includes(stat as RatioStat)) {
    return { ok: false, error: `stat must be one of ${VALID_STATS.join(", ")}.` };
  }
  const st = stat as RatioStat;
  if (!Array.isArray(control) || !Array.isArray(treated) || control.length < 3 || treated.length < 3) {
    return { ok: false, error: "Need at least 3 finite values in each group." };
  }
  if (!control.every((v) => typeof v === "number" && Number.isFinite(v)) || !treated.every((v) => typeof v === "number" && Number.isFinite(v))) {
    return { ok: false, error: "All control and treated values must be finite numbers." };
  }
  if (!Number.isInteger(nBoot) || nBoot < 200 || nBoot > 10000) {
    return { ok: false, error: "nBoot must be an integer in [200, 10000]." };
  }
  if (!Number.isFinite(seed)) {
    return { ok: false, error: "seed must be finite." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must be in (0, 0.5)." };
  }
  if (st === "gmr" && (control.some((v) => v <= 0) || treated.some((v) => v <= 0))) {
    return { ok: false, error: "Geometric mean ratio (gmr) requires all values > 0." };
  }

  const ratioFn = (c: number[], t: number[]): number => {
    const den = st === "mean-ratio" ? mean(c) : st === "gmr" ? geoMean(c) : median(c);
    const num = st === "mean-ratio" ? mean(t) : st === "gmr" ? geoMean(t) : median(t);
    return num / den;
  };
  const den0 = st === "mean-ratio" ? mean(control) : st === "gmr" ? geoMean(control) : median(control);
  if (Math.abs(den0) < 1e-12) {
    return { ok: false, error: "Control denominator is zero; ratio is undefined." };
  }
  const thetaHat = ratioFn(control, treated);

  // Deterministic bootstrap
  const rng = mulberry32(Math.trunc(seed));
  const nc = control.length;
  const nt = treated.length;
  const cSample = new Array<number>(nc);
  const tSample = new Array<number>(nt);
  const boot: number[] = [];
  for (let b = 0; b < nBoot; b++) {
    for (let i = 0; i < nc; i++) cSample[i] = control[Math.floor(rng() * nc)];
    for (let j = 0; j < nt; j++) tSample[j] = treated[Math.floor(rng() * nt)];
    const r = ratioFn(cSample, tSample);
    if (Number.isFinite(r)) boot.push(r);
  }
  if (boot.length < Math.floor(nBoot * 0.9)) {
    return { ok: false, error: "Too many non-finite bootstrap ratio replicates (near-zero control denominator)." };
  }
  boot.sort((a, b) => a - b);

  // Bias-correction z0
  let below = 0;
  for (let i = 0; i < boot.length; i++) if (boot[i] < thetaHat) below++;
  const prop = Math.min(1 - 0.5 / boot.length, Math.max(0.5 / boot.length, below / boot.length));
  const z0 = normInv(prop);

  // Two-sample leave-one-out jackknife acceleration (each group centered at its own mean)
  const jkC: number[] = [];
  for (let i = 0; i < nc; i++) {
    const r = ratioFn(control.filter((_, k) => k !== i), treated);
    if (Number.isFinite(r)) jkC.push(r);
  }
  const jkT: number[] = [];
  for (let j = 0; j < nt; j++) {
    const r = ratioFn(control, treated.filter((_, k) => k !== j));
    if (Number.isFinite(r)) jkT.push(r);
  }
  const mC = mean(jkC);
  const mT = mean(jkT);
  let numA = 0;
  let denA = 0;
  for (const v of jkC) {
    const u = mC - v;
    numA += u * u * u;
    denA += u * u;
  }
  for (const v of jkT) {
    const u = mT - v;
    numA += u * u * u;
    denA += u * u;
  }
  const acceleration = denA > 0 ? numA / (6 * Math.pow(denA, 1.5)) : 0;

  const zLo = normInv(alpha / 2);
  const zHi = normInv(1 - alpha / 2);
  const adjP = (zAlpha: number) => {
    const num = z0 + zAlpha;
    const denom = 1 - acceleration * num;
    if (Math.abs(denom) < 1e-6) return zAlpha < 0 ? 0 : 1;
    return normCdf(z0 + num / denom);
  };
  const bcaLo = quantile(boot, adjP(zLo));
  const bcaHi = quantile(boot, adjP(zHi));
  const pctLo = quantile(boot, alpha / 2);
  const pctHi = quantile(boot, 1 - alpha / 2);

  // Parametric Fieller CI for mean-ratio (normal z approximation for simplicity & stability)
  let fiellerLo: number | null = null;
  let fiellerHi: number | null = null;
  if (st === "mean-ratio") {
    const mc = mean(control);
    const mt = mean(treated);
    const vc = control.reduce((s, x) => s + (x - mc) ** 2, 0) / (nc - 1) / nc;
    const vt = treated.reduce((s, x) => s + (x - mt) ** 2, 0) / (nt - 1) / nt;
    const z2 = zHi * zHi;
    const g = (z2 * vc) / (mc * mc);
    if (g < 1) {
      const center = thetaHat / (1 - g);
      const half = (zHi / (Math.abs(mc) * (1 - g))) * Math.sqrt(vt + thetaHat * thetaHat * vc - g * vt);
      fiellerLo = center - half;
      fiellerHi = center + half;
    }
  }

  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      [`Observed (${st})`, thetaHat.toFixed(4)],
      ["BCa CI low", bcaLo.toFixed(4)],
      ["BCa CI high", bcaHi.toFixed(4)],
      ["Percentile CI low", pctLo.toFixed(4)],
      ["Percentile CI high", pctHi.toFixed(4)],
      ["Fieller CI low", fiellerLo === null ? "—" : fiellerLo.toFixed(4)],
      ["Fieller CI high", fiellerHi === null ? "—" : fiellerHi.toFixed(4)],
      ["Bias correction (z₀)", z0.toFixed(4)],
      ["Acceleration (a)", acceleration.toFixed(4)],
    ],
  };
  return { ok: true, stat: st, thetaHat, z0, acceleration, bcaLo, bcaHi, pctLo, pctHi, fiellerLo, fiellerHi, nBoot, seed, tableData };
}
