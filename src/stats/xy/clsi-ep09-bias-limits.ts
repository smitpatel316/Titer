// CLSI EP09 Method Comparison Predicted Bias at MDL, Total Error & Sigma (Roadmap S2-272).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseEp09PairsText(raw: string): Result<{ ref: number[]; test: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Provide at least 4 paired (ref, test) rows." };
  const bad = /^(nan|inf(inity)?)$/i;
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  if (first.length !== 2) return { ok: false, error: "Each row needs 2 columns: ref, test." };
  if (bad.test(first[0]) || bad.test(first[1])) return { ok: false, error: "First row contains NaN/Infinity." };
  // Header only when BOTH cells are non-numeric; a mixed first row is data
  // with a bad cell and must error below, not be silently swallowed.
  const hasHeader = !Number.isFinite(Number(first[0])) && !Number.isFinite(Number(first[1]));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const ref: number[] = [];
  const test: number[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 2) return { ok: false, error: `Row ${i + 1} needs 2 columns: ref, test.` };
    if (bad.test(toks[0]) || bad.test(toks[1])) return { ok: false, error: `Row ${i + 1} contains NaN/Infinity.` };
    const r = Number(toks[0]);
    const t = Number(toks[1]);
    if (!Number.isFinite(r) || !Number.isFinite(t)) return { ok: false, error: `Row ${i + 1} has non-numeric values.` };
    ref.push(r);
    test.push(t);
  }
  if (ref.length < 4) return { ok: false, error: "Provide at least 4 numeric pairs." };
  return finiteOk({ ok: true, ref, test });
}

function logGamma(z: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245016, 0.00120865097386618, -5.395239384953e-6];
  let y = z; let tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaCf(x: number, a: number, b: number): number {
  let c = 1; let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d; let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

function betai(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betaCf(x, a, b)) / a : 1 - (bt * betaCf(1 - x, b, a)) / b;
}

// Exact two-sided 95% Student-t critical value by bisection on the
// incomplete-beta tail (the previous 1.96*(1+1.2/df) approximation was
// 3.14 at df=2 vs the true 4.30, understating the bias CI by ~27%).
function tCrit975(df: number): number {
  let lo = 0; let hi = 100;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const tail = betai(df / (df + mid * mid), df / 2, 0.5);
    if (tail > 0.05) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface ClsiEp09Result {
  n: number;
  slope: number;
  intercept: number;
  mdl: number;
  biasAtMdl: number;
  biasPct: number;
  biasCiLo: number;
  biasCiHi: number;
  totalErrorPct: number;
  sigma: number;
  pass: boolean;
  tableData: TableData;
}

export function computeClsiEp09BiasLimits(input: {
  ref: number[];
  test: number[];
  mdl?: number;
  cvPct?: number;
  teaPct?: number;
}): Result<ClsiEp09Result> {
  const { ref, test } = input ?? {};
  const cvPct = input?.cvPct ?? 3.0;
  const teaPct = input?.teaPct ?? 15.0;
  if (!Array.isArray(ref) || !Array.isArray(test) || ref.length < 4 || ref.length !== test.length) {
    return { ok: false, error: "Provide paired ref and test arrays of matching length >= 4." };
  }
  if (ref.some((v) => !Number.isFinite(v)) || test.some((v) => !Number.isFinite(v)) ||
      !Number.isFinite(cvPct) || cvPct <= 0 || !Number.isFinite(teaPct) || teaPct <= 0) {
    return { ok: false, error: "All values must be finite with CV% > 0 and TEa% > 0." };
  }
  const n = ref.length;
  const xBar = ref.reduce((s, v) => s + v, 0) / n;
  const yBar = test.reduce((s, v) => s + v, 0) / n;
  const mdl = input?.mdl ?? xBar;
  if (!Number.isFinite(mdl) || mdl === 0) return { ok: false, error: "Medical decision level X_c must be non-zero finite." };

  let sxx = 0; let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = ref[i] - xBar;
    sxx += dx * dx;
    sxy += dx * (test[i] - yBar);
  }
  if (!(sxx > 0) || !Number.isFinite(sxx) || !Number.isFinite(sxy)) return { ok: false, error: "Reference values have zero variance or overflow the OLS sums." };
  const slope = sxy / sxx;
  const intercept = yBar - slope * xBar;

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const res = test[i] - (intercept + slope * ref[i]);
    sse += res * res;
  }
  const sRes = Math.sqrt(sse / Math.max(1, n - 2));
  const seBias = sRes * Math.sqrt(1 / n + ((mdl - xBar) * (mdl - xBar)) / sxx);
  const tCrit = tCrit975(Math.max(1, n - 2));
  const biasAtMdl = intercept + slope * mdl - mdl;
  const biasPct = (biasAtMdl / mdl) * 100;
  const biasCiLo = biasAtMdl - tCrit * seBias;
  const biasCiHi = biasAtMdl + tCrit * seBias;
  const totalErrorPct = Math.abs(biasPct) + 1.96 * cvPct;
  const sigma = (teaPct - Math.abs(biasPct)) / cvPct;
  const pass = totalErrorPct <= teaPct;
  if (![slope, intercept, biasAtMdl, biasPct, biasCiLo, biasCiHi, totalErrorPct, sigma].every(Number.isFinite)) {
    return { ok: false, error: "EP09 fit overflowed to a non-finite value; rescale the paired values." };
  }

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["OLS fit (test vs ref)", `y = ${slope.toFixed(3)}x + ${intercept.toFixed(2)}`, `n=${n}`],
      [`Predicted bias @ ${mdl.toFixed(1)}`, `${biasAtMdl.toFixed(2)} (${biasPct.toFixed(2)}%)`, `95% CI [${biasCiLo.toFixed(2)}, ${biasCiHi.toFixed(2)}]`],
      ["Total Error (|Bias%| + 1.96·CV%)", `${totalErrorPct.toFixed(2)}%`, `TEa=${teaPct.toFixed(1)}%`],
      ["Six Sigma metric", sigma.toFixed(2), pass ? "PASS" : "FAIL"],
    ],
  };

  return finiteOk({ ok: true, n, slope, intercept, mdl, biasAtMdl, biasPct, biasCiLo, biasCiHi, totalErrorPct, sigma, pass, tableData });
}
