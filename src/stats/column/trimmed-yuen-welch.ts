// Yuen's Trimmed-Mean t-Test with Winsorized Variance & Robust Effect Size (Roadmap S2-199).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseTwoSampleTrimmedText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Provide exactly 2 lines (one per sample)." };
  const parseLine = (l: string) => {
    const body = l.includes(":") ? l.slice(l.indexOf(":") + 1) : l;
    const toks = body.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return null;
      vals.push(n);
    }
    return vals;
  };
  const x = parseLine(lines[0]);
  const y = parseLine(lines[1]);
  if (!x || !y) return { ok: false, error: "All sample values must be finite numbers." };
  if (x.length < 5 || y.length < 5) return { ok: false, error: "Each sample needs at least 5 observations." };
  return { ok: true, x, y };
}

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb; const qap = aa + 1; const qam = aa - 1;
    let c = 1; let d = 1 - (qab * xx) / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function tQuantile(p: number, df: number): number {
  let lo = 0; let hi = 40;
  const target = 2 * (1 - p);
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const twoSided = betaInc(df / (df + mid * mid), df / 2, 0.5);
    if (twoSided > target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

function trimmedStats(vals: number[], trim: number) {
  const s = [...vals].sort((a, b) => a - b);
  const n = s.length;
  const g = Math.min(Math.floor(trim * n), Math.floor((n - 2) / 2));
  const h = n - 2 * g;
  const trimmedMean = s.slice(g, n - g).reduce((a, b) => a + b, 0) / h;
  const loVal = s[g];
  const hiVal = s[n - g - 1];
  const win = s.map((v, i) => (i < g ? loVal : i >= n - g ? hiVal : v));
  const winMean = win.reduce((a, b) => a + b, 0) / n;
  const winVar = win.reduce((acc, v) => acc + (v - winMean) ** 2, 0) / (n - 1);
  const d = ((n - 1) * winVar) / (h * (h - 1));
  return { n, g, h, trimmedMean, winVar, d };
}

export interface YuenWelchResult {
  trim: number;
  trimmedMeanX: number;
  trimmedMeanY: number;
  diff: number;
  se: number;
  df: number;
  tStat: number;
  pValue: number;
  ci95Lo: number;
  ci95Hi: number;
  robustDeltaR: number;
  tableData: TableData;
}

export function computeTrimmedYuenWelch(input: {
  x: number[];
  y: number[];
  trim?: number;
}): Result<YuenWelchResult> {
  const { x, y } = input ?? {};
  const trim = input?.trim ?? 0.2;
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 5 || y.length < 5) {
    return { ok: false, error: "Each sample needs at least 5 observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All values must be finite numbers." };
  }
  if (!Number.isFinite(trim) || trim < 0.05 || trim > 0.25) {
    return { ok: false, error: "Trim fraction must be in [0.05, 0.25]." };
  }
  const sx = trimmedStats(x, trim);
  const sy = trimmedStats(y, trim);
  const dSum = sx.d + sy.d;
  if (dSum <= 0) return { ok: false, error: "Winsorized variance is zero in both samples." };
  const diff = sx.trimmedMean - sy.trimmedMean;
  const se = Math.sqrt(dSum);
  const df = (dSum * dSum) / ((sx.d * sx.d) / (sx.h - 1) + (sy.d * sy.d) / (sy.h - 1));
  const tStat = diff / se;
  const pValue = Math.min(1, Math.max(0, betaInc(df / (df + tStat * tStat), df / 2, 0.5)));
  const tCrit = tQuantile(0.975, df);
  const ci95Lo = diff - tCrit * se;
  const ci95Hi = diff + tCrit * se;
  const swPooled = Math.sqrt(((sx.n - 1) * sx.winVar + (sy.n - 1) * sy.winVar) / (sx.n + sy.n - 2));
  // AKP constant c_gamma = sqrt(Var of normal winsorized at gamma-quantile);
  // 0.642 is only the gamma=0.20 value, but trim here ranges 0.05-0.25.
  const cGamma = (() => {
    const z = (() => {
      const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
      const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
      const p = 1 - trim;
      const r = p - 0.5;
      const s = r * r;
      return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
    })();
    const phiZ = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    const varW = (1 - 2 * trim) - 2 * z * phiZ + 2 * trim * z * z;
    return Math.sqrt(Math.max(0, varW));
  })();
  const robustDeltaR = swPooled > 0 ? (cGamma * diff) / swPooled : 0;

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Trimmed means (X / Y)", `${sx.trimmedMean.toFixed(3)} / ${sy.trimmedMean.toFixed(3)}`, `${(trim * 100).toFixed(0)}% trim`],
      ["Difference (95% CI)", diff.toFixed(3), `[${ci95Lo.toFixed(3)}, ${ci95Hi.toFixed(3)}]`],
      ["Yuen t / df", `${tStat.toFixed(3)} / ${df.toFixed(2)}`, `p=${pValue.toFixed(4)}`],
      ["Robust δ_R (AKP)", robustDeltaR.toFixed(3), `h1=${sx.h}, h2=${sy.h}`],
    ],
  };

  return { ok: true, trim, trimmedMeanX: sx.trimmedMean, trimmedMeanY: sy.trimmedMean, diff, se, df, tStat, pValue, ci95Lo, ci95Hi, robustDeltaR, tableData };
}
