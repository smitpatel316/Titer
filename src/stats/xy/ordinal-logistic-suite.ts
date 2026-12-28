// Proportional Odds Ordinal Logistic Regression Suite (Roadmap S2-119).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseOrdinalText(
  text: string,
): { ok: true; xs: number[]; ys: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must have exactly 2 numeric values (x, level).` };
    }
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    xs.push(x);
    ys.push(y);
  }
  if (xs.length === 0) {
    return { ok: false, error: "No valid (x, level) rows found." };
  }
  return { ok: true, xs, ys };
}

function sigmoid(u: number): number {
  if (u >= 0) {
    const e = Math.exp(-Math.min(u, 40));
    return 1 / (1 + e);
  }
  const e = Math.exp(Math.max(u, -40));
  return e / (1 + e);
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const e = new Array<number>(n).fill(0);
    e[j] = 1;
    const sol = solveLinear(A, e);
    if (!sol) return null;
    cols.push(sol);
  }
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => cols[j][i]));
}

function centralGrad(fn: (v: number[]) => number, v: number[], h = 1e-5): number[] {
  const g = new Array<number>(v.length);
  for (let i = 0; i < v.length; i++) {
    const vp = v.slice();
    const vm = v.slice();
    vp[i] += h;
    vm[i] -= h;
    g[i] = (fn(vp) - fn(vm)) / (2 * h);
  }
  return g;
}

function centralHess(fn: (v: number[]) => number, v: number[], h = 1e-4): number[][] {
  const d = v.length;
  const f0 = fn(v);
  const H: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  for (let i = 0; i < d; i++) {
    const vp = v.slice();
    const vm = v.slice();
    vp[i] += h;
    vm[i] -= h;
    H[i][i] = (fn(vp) - 2 * f0 + fn(vm)) / (h * h);
    for (let j = i + 1; j < d; j++) {
      const vpp = v.slice();
      const vpm = v.slice();
      const vmp = v.slice();
      const vmm = v.slice();
      vpp[i] += h; vpp[j] += h;
      vpm[i] += h; vpm[j] -= h;
      vmp[i] -= h; vmp[j] += h;
      vmm[i] -= h; vmm[j] -= h;
      const hij = (fn(vpp) - fn(vpm) - fn(vmp) + fn(vmm)) / (4 * h * h);
      H[i][j] = hij;
      H[j][i] = hij;
    }
  }
  return H;
}

export type OrdinalLogisticResult =
  | {
      ok: true;
      n: number;
      levels: number[];
      thresholds: number[];
      beta: number;
      seBeta: number;
      zStat: number;
      pValue: number;
      oddsRatio: number;
      orCiLow: number;
      orCiHigh: number;
      logLik: number;
      llNull: number;
      pseudoR2: number;
      aic: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitOrdinalLogistic(xs: number[], ys: number[]): OrdinalLogisticResult {
  const n = xs.length;
  if (n !== ys.length || n < 9) {
    return { ok: false, error: "At least 9 paired (x, level) observations are required." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and ordinal level values must be finite numbers." };
    }
    if (!Number.isInteger(ys[i])) {
      return { ok: false, error: `Ordinal response must be an integer level (got ${ys[i]}).` };
    }
  }

  const levels = Array.from(new Set(ys)).sort((a, b) => a - b);
  const K = levels.length;
  if (K < 3) {
    return { ok: false, error: "At least 3 distinct ordered integer levels are required." };
  }
  if (n <= K) {
    return {
      ok: false,
      error: `Too few observations (${n}) for ${K} ordinal levels: the ${K} parameters (cutpoints + slope) would saturate the data.`,
    };
  }
  const levelMap = new Map(levels.map((l, idx) => [l, idx]));
  const yIdx = ys.map((y) => levelMap.get(y)!);
  const counts = new Array<number>(K).fill(0);
  for (const idx of yIdx) counts[idx]++;

  const mx = xs.reduce((s, v) => s + v / n, 0);
  // Scale-safe sd (raw squared deviations overflow at |x| ~ 1e200 and
  // underflow at |x| ~ 1e-200); no absolute sx floor, so x measured on
  // a 1e-13 scale standardizes exactly like x on a unit scale. Exact
  // constant x is still refused via dmax = 0.
  const dmax = xs.every((v) => v === xs[0]) ? 0 : xs.reduce((m, v) => Math.max(m, Math.abs(v - mx)), 0);
  const sx = dmax > 0 ? dmax * Math.sqrt(xs.reduce((s, v) => s + ((v - mx) / dmax) ** 2, 0) / n) : 0;
  if (!(sx > 0) || !Number.isFinite(sx)) {
    return { ok: false, error: "Predictor x must have positive variance." };
  }
  const zs = xs.map((x) => (x - mx) / sx);

  // (Quasi-)complete separation: level x-ranges ordered without overlap
  // makes the proportional-odds slope diverge to +/-Infinity; there is no
  // finite MLE to report (unlike Firth, this suite has no penalization).
  const minX = new Array<number>(K).fill(Infinity);
  const maxX = new Array<number>(K).fill(-Infinity);
  for (let i = 0; i < n; i++) {
    if (xs[i] < minX[yIdx[i]]) minX[yIdx[i]] = xs[i];
    if (xs[i] > maxX[yIdx[i]]) maxX[yIdx[i]] = xs[i];
  }
  let separatedInc = true;
  let separatedDec = true;
  for (let j = 0; j + 1 < K; j++) {
    if (!(maxX[j] <= minX[j + 1])) separatedInc = false;
    if (!(minX[j] >= maxX[j + 1])) separatedDec = false;
  }
  if (separatedInc || separatedDec) {
    return {
      ok: false,
      error:
        "Ordinal levels are (quasi-)completely separated by x, so the proportional-odds slope diverges and no finite MLE exists.",
    };
  }

  // Null log-likelihood
  let llNull = 0;
  for (const c of counts) {
    if (c > 0) llNull += c * Math.log(c / n);
  }

  // Raw log-likelihood in (alpha_1..alpha_{K-1}, beta)
  const llRaw = (xVec: number[], params: number[]): number => {
    const beta = params[K - 1];
    let ll = 0;
    for (let i = 0; i < n; i++) {
      const idx = yIdx[i];
      const pHi = idx === K - 1 ? 1 : sigmoid(params[idx] - beta * xVec[i]);
      const pLo = idx === 0 ? 0 : sigmoid(params[idx - 1] - beta * xVec[i]);
      const prob = Math.max(pHi - pLo, 1e-15);
      ll += Math.log(prob);
    }
    return ll;
  };

  // Unconstrained parameterization for strictly ordered thresholds
  const unpack = (u: number[]): number[] => {
    const out = new Array<number>(K);
    out[0] = u[0];
    for (let j = 1; j < K - 1; j++) {
      out[j] = out[j - 1] + Math.exp(Math.min(Math.max(u[j], -12), 12));
    }
    out[K - 1] = u[K - 1];
    return out;
  };

  const obj = (u: number[]) => llRaw(zs, unpack(u));

  // Initialize from empirical cumulative logits
  const initAlphas: number[] = [];
  let cum = 0;
  for (let j = 0; j < K - 1; j++) {
    cum += counts[j];
    const p = Math.min(Math.max(cum / n, 0.02), 0.98);
    initAlphas.push(Math.log(p / (1 - p)));
  }
  let u = new Array<number>(K).fill(0);
  u[0] = initAlphas[0];
  for (let j = 1; j < K - 1; j++) {
    u[j] = Math.log(Math.max(initAlphas[j] - initAlphas[j - 1], 0.1));
  }
  u[K - 1] = 0;

  let curLl = obj(u);
  for (let iter = 0; iter < 80; iter++) {
    const g = centralGrad(obj, u, 1e-5);
    const gNorm = Math.sqrt(g.reduce((s, v) => s + v * v, 0));
    if (gNorm < 1e-7) break;
    const H = centralHess(obj, u, 1e-4);

    let moved = false;
    for (const damp of [1e-6, 1e-4, 1e-2, 1, 10, 100]) {
      const A = H.map((row, i) => row.map((val, j) => -val + (i === j ? damp : 0)));
      const d = solveLinear(A, g);
      if (!d) continue;
      const gdotd = g.reduce((s, v, i) => s + v * d[i], 0);
      if (!(gdotd > 0)) continue;
      let step = 1.0;
      for (let ls = 0; ls < 12; ls++) {
        const cand = u.map((val, i) => val + step * d[i]);
        const cLl = obj(cand);
        if (Number.isFinite(cLl) && cLl > curLl + 1e-12) {
          u = cand;
          curLl = cLl;
          moved = true;
          break;
        }
        step *= 0.5;
      }
      if (moved) break;
    }
    if (!moved) break;
  }

  const stdParams = unpack(u);
  const beta = stdParams[K - 1] / sx;
  const thresholds = stdParams.slice(0, K - 1).map((a) => a + beta * mx);
  const rawParams = [...thresholds, beta];
  const logLik = llRaw(xs, rawParams);

  // Covariance in the standardized parameterization, then rescale: a
  // fixed absolute Hessian step on raw parameters is not scale-invariant
  // (x rescaled by 1e6 or 1e-6 makes the step swamp or vanish against
  // beta), which silently produced seBeta = 0, p = 1 and a degenerate CI.
  const Hstd = centralHess((p) => llRaw(zs, p), stdParams, 1e-4);
  const info = Hstd.map((row) => row.map((v) => -v));
  const cov = invertMatrix(info);
  const rawVar = cov ? cov[K - 1][K - 1] / (sx * sx) : NaN;
  if (
    !Number.isFinite(beta) ||
    !Number.isFinite(logLik) ||
    !thresholds.every(Number.isFinite) ||
    !(rawVar > 0) ||
    !Number.isFinite(rawVar)
  ) {
    return {
      ok: false,
      error:
        "Ordinal fit did not yield a finite estimate with estimable standard errors (singular information matrix); no Wald inference is reported.",
    };
  }
  const seBeta = Math.sqrt(rawVar);
  const zStat = beta / seBeta;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));
  // Cap the exponent symmetrically (as in the Firth suite) so the OR and
  // its CI stay finite and ordered even when |beta| is huge purely
  // because x is measured on a tiny scale.
  const clampExp = (v: number) => Math.exp(Math.min(Math.max(v, -50), 50));
  const oddsRatio = clampExp(beta);
  const orCiLow = clampExp(beta - 1.95996398454 * seBeta);
  const orCiHigh = clampExp(beta + 1.95996398454 * seBeta);
  const pseudoR2 = llNull < 0 ? Math.min(1, Math.max(0, 1 - logLik / llNull)) : 0;
  const aic = 2 * K - 2 * logLik;

  const rows: string[][] = [
    ["Slope (β)", beta.toFixed(4), `SE = ${seBeta.toFixed(4)}`],
    ["Odds Ratio (per +1 x)", oddsRatio.toFixed(3), `95% CI [${orCiLow.toFixed(3)}, ${orCiHigh.toFixed(3)}]`],
    ["Wald z / p-value", zStat.toFixed(3), pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)],
    ...thresholds.map((t, j) => [`Cutpoint α${j + 1} (${levels[j]}|${levels[j + 1]})`, t.toFixed(4), "threshold"]),
    ["McFadden pseudo-R²", pseudoR2.toFixed(4), `AIC = ${aic.toFixed(2)}`],
  ];

  return {
    ok: true,
    n,
    levels,
    thresholds,
    beta,
    seBeta,
    zStat,
    pValue,
    oddsRatio,
    orCiLow,
    orCiHigh,
    logLik,
    llNull,
    pseudoR2,
    aic,
    tableData: {
      columns: ["Parameter", "Estimate", "Details"],
      rows,
    },
  };
}
