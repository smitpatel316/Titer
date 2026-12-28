// Ferrari & Cribari-Neto (2004) Beta Regression Suite (Roadmap S2-120).
import { lgamma, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseProportionText(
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
      return { ok: false, error: `Line ${i + 1} must have exactly 2 numeric values (x, y).` };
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
    return { ok: false, error: "No valid (x, y) rows found." };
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

export type BetaRegResult =
  | {
      ok: true;
      n: number;
      b0: number;
      b1: number;
      phi: number;
      seB0: number;
      seB1: number;
      zB1: number;
      pValue: number;
      pseudoR2: number;
      logLik: number;
      aic: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitBetaRegression(xs: number[], ys: number[]): BetaRegResult {
  const n = xs.length;
  if (n !== ys.length || n < 6) {
    return { ok: false, error: "At least 6 paired (x, y) observations are required." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and y values must be finite numbers." };
    }
    if (ys[i] <= 0 || ys[i] >= 1) {
      return { ok: false, error: `Proportion y must lie strictly in (0, 1) (got ${ys[i]}).` };
    }
  }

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
  if (ys.every((y) => y === ys[0])) {
    return {
      ok: false,
      error:
        "All proportions y are identical, so the beta precision phi diverges and no finite MLE exists.",
    };
  }
  const logits = ys.map((y) => Math.log(y / (1 - y)));
  const logYs = ys.map((y) => Math.log(y));
  const log1mYs = ys.map((y) => Math.log(1 - y));

  // Initialize from OLS on logit(y) vs standardized z
  const ml = logits.reduce((s, v) => s + v, 0) / n;
  let b1Init = 0;
  for (let i = 0; i < n; i++) b1Init += zs[i] * (logits[i] - ml);
  b1Init /= n;
  const b0Init = ml;

  // Approximate precision phi from residual variance in logit space
  let rss = 0;
  for (let i = 0; i < n; i++) {
    const mu = sigmoid(b0Init + b1Init * zs[i]);
    const e = ys[i] - mu;
    const v = mu * (1 - mu);
    rss += (e * e) / Math.max(v, 1e-6);
  }
  const phiInit = Math.min(Math.max(n / Math.max(rss, 1e-4) - 1, 2), 50);

  const llEval = (xVec: number[], p: number[]): number => {
    const b0 = p[0];
    const b1 = p[1];
    const phi = Math.exp(Math.min(Math.max(p[2], -5), 10));
    const lgPhi = lgamma(phi);
    let ll = 0;
    for (let i = 0; i < n; i++) {
      const mu = Math.min(Math.max(sigmoid(b0 + b1 * xVec[i]), 1e-9), 1 - 1e-9);
      const a = mu * phi;
      const b = (1 - mu) * phi;
      ll += lgPhi - lgamma(a) - lgamma(b) + (a - 1) * logYs[i] + (b - 1) * log1mYs[i];
    }
    return ll;
  };

  let theta = [b0Init, b1Init, Math.log(phiInit)];
  let curLl = llEval(zs, theta);
  for (let iter = 0; iter < 80; iter++) {
    const g = centralGrad((t) => llEval(zs, t), theta, 1e-5);
    const gNorm = Math.sqrt(g.reduce((s, v) => s + v * v, 0));
    if (gNorm < 1e-7) break;
    const H = centralHess((t) => llEval(zs, t), theta, 1e-4);

    let moved = false;
    for (const damp of [1e-6, 1e-4, 1e-2, 1, 10, 100]) {
      const A = H.map((row, i) => row.map((val, j) => -val + (i === j ? damp : 0)));
      const d = solveLinear(A, g);
      if (!d) continue;
      const gdotd = g.reduce((s, v, i) => s + v * d[i], 0);
      if (!(gdotd > 0)) continue;
      let step = 1.0;
      for (let ls = 0; ls < 12; ls++) {
        const cand = theta.map((val, i) => val + step * d[i]);
        cand[2] = Math.min(Math.max(cand[2], -5), 10);
        const cLl = llEval(zs, cand);
        if (Number.isFinite(cLl) && cLl > curLl + 1e-12) {
          theta = cand;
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

  if (!theta.every(Number.isFinite) || theta[2] >= 9.999 || theta[2] <= -4.999) {
    return {
      ok: false,
      error:
        "Beta precision phi ran to the boundary of the search range (near-perfect or degenerate fit), so no finite MLE with estimable standard errors exists.",
    };
  }
  const b1 = theta[1] / sx;
  const b0 = theta[0] - b1 * mx;
  const phi = Math.exp(theta[2]);
  const rawTheta = [b0, b1, theta[2]];
  const logLik = llEval(xs, rawTheta);

  // Covariance in the standardized parameterization, then transform
  // (b1 = b1Std / sx, b0 = b0Std - (mx / sx) * b1Std): a fixed absolute
  // Hessian step on raw parameters is not scale-invariant (x rescaled by
  // 1e6 or 1e-6 makes the step swamp or vanish against b1), which
  // silently produced seB1 = 0 and p = 1.
  const Hstd = centralHess((t) => llEval(zs, t), theta, 1e-4);
  const info = Hstd.map((row) => row.map((v) => -v));
  const cov = invertMatrix(info);
  const ratio = mx / sx;
  const varB1 = cov ? cov[1][1] / (sx * sx) : NaN;
  const varB0 = cov ? cov[0][0] - 2 * ratio * cov[0][1] + ratio * ratio * cov[1][1] : NaN;
  if (
    !Number.isFinite(b0) ||
    !Number.isFinite(b1) ||
    !Number.isFinite(logLik) ||
    !(varB0 > 0) ||
    !(varB1 > 0) ||
    !Number.isFinite(varB0) ||
    !Number.isFinite(varB1)
  ) {
    return {
      ok: false,
      error:
        "Beta fit did not yield a finite estimate with estimable standard errors (singular information matrix); no Wald inference is reported.",
    };
  }
  const seB0 = Math.sqrt(varB0);
  const seB1 = Math.sqrt(varB1);
  const zB1 = b1 / seB1;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zB1)))));

  // Ferrari & Cribari-Neto pseudo-R² = corr(logit(y), eta)^2
  const etas = xs.map((x) => b0 + b1 * x);
  const mEta = etas.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let d1 = 0;
  let d2 = 0;
  for (let i = 0; i < n; i++) {
    const a = logits[i] - ml;
    const b = etas[i] - mEta;
    num += a * b;
    d1 += a * a;
    d2 += b * b;
  }
  const pseudoR2 = d1 > 0 && d2 > 0 ? Math.min(1, Math.max(0, (num * num) / (d1 * d2))) : 0;
  const aic = 6 - 2 * logLik;

  return {
    ok: true,
    n,
    b0,
    b1,
    phi,
    seB0,
    seB1,
    zB1,
    pValue,
    pseudoR2,
    logLik,
    aic,
    tableData: {
      columns: ["Parameter", "Estimate", "Details"],
      rows: [
        ["Intercept (β0)", b0.toFixed(4), `SE = ${seB0.toFixed(4)}`],
        ["Slope (β1)", b1.toFixed(4), `SE = ${seB1.toFixed(4)}`],
        ["Precision (φ)", phi.toFixed(2), "logit link"],
        ["Wald z / p-value", zB1.toFixed(3), pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)],
        ["Pseudo-R² / AIC", pseudoR2.toFixed(4), `AIC = ${aic.toFixed(2)}`],
      ],
    },
  };
}
