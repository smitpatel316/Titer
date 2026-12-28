// Right-Censored Log-Logistic Accelerated Failure Time (AFT) Model (Roadmap S2-139).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type LogLogisticAftRow = {
  time: number;
  event: 0 | 1;
  x: number;
};

export function parseLogLogisticAftText(
  text: string,
): { ok: true; rows: LogLogisticAftRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: LogLogisticAftRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 3) {
      return { ok: false, error: `Line ${i + 1} must be: time, event(0/1), covariate x.` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[0]) &&
      /[a-zA-Z]/.test(parts[0]) &&
      !/^(nan|inf)/i.test(parts[0])
    ) {
      continue;
    }
    const time = parseStrictFinite(parts[0]);
    const ev = parseStrictFinite(parts[1]);
    const x = parseStrictFinite(parts[2]);
    if (time === null || ev === null || x === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (time <= 0) return { ok: false, error: `Line ${i + 1} time must be > 0.` };
    if (ev !== 0 && ev !== 1) return { ok: false, error: `Line ${i + 1} event must be 0 or 1.` };
    rows.push({ time, event: ev, x });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid survival rows found." };
  }
  return { ok: true, rows };
}

export type LogLogisticAftResult =
  | {
      ok: true;
      n: number;
      events: number;
      beta0: number;
      beta1: number;
      seBeta1: number;
      shape: number;
      sigma: number;
      baselineMedian: number;
      accelerationFactor: number;
      afCiLow: number;
      afCiHigh: number;
      waldZ: number;
      pValue: number;
      logLik: number;
      aic: number;
      iterations: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

function softplus(u: number): number {
  if (u > 0) return u + Math.log1p(Math.exp(-u));
  return Math.log1p(Math.exp(u));
}

function sigmoid(u: number): number {
  if (u >= 0) {
    const e = Math.exp(-u);
    return 1 / (1 + e);
  }
  const e = Math.exp(u);
  return e / (1 + e);
}

function solve3x3(A: number[][], b: number[]): number[] | null {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (!(Math.abs(M[pivot][col]) > 1e-14)) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const pv = M[col][col];
    for (let r = col + 1; r < 3; r++) {
      const f = M[r][col] / pv;
      for (let c = col; c < 4; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = M[r][3];
    for (let c = r + 1; c < 3; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
    if (!Number.isFinite(x[r])) return null;
  }
  return x;
}

function invert3x3(A: number[][]): number[][] | null {
  const cols: number[][] = [];
  for (let j = 0; j < 3; j++) {
    const e = [j === 0 ? 1 : 0, j === 1 ? 1 : 0, j === 2 ? 1 : 0];
    const col = solve3x3(A, e);
    if (!col) return null;
    cols.push(col);
  }
  return [
    [cols[0][0], cols[1][0], cols[2][0]],
    [cols[0][1], cols[1][1], cols[2][1]],
    [cols[0][2], cols[1][2], cols[2][2]],
  ];
}

export function fitLogLogisticAft(rows: LogLogisticAftRow[]): LogLogisticAftResult {
  const n = rows.length;
  if (n < 8) {
    return { ok: false, error: "At least 8 rows are required for log-logistic AFT MLE." };
  }
  let events = 0;
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time <= 0) {
      return { ok: false, error: "All survival times must be finite and > 0." };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: "Event indicator must be 0 (censored) or 1 (event)." };
    }
    if (!Number.isFinite(r.x)) {
      return { ok: false, error: "All covariate values x must be finite numbers." };
    }
    if (r.event === 1) events++;
  }
  if (events < 4) {
    return { ok: false, error: "At least 4 observed events are required." };
  }

  // Scale-safe standardization: raw mean/variance overflow at |x| ~1e200
  // (xSd = Infinity, z = 0) and underflow at ~1e-200 (spurious "constant").
  // Standardize in shifted/scaled units, then recover xMean/xSd; xSd may
  // legitimately overflow only when the x spread itself exceeds ~1e308.
  const xShift = rows[0].x;
  let xRange = 0;
  for (const r of rows) xRange = Math.max(xRange, Math.abs(r.x - xShift));
  if (!(xRange > 0)) {
    return { ok: false, error: "Covariate x must not be constant." };
  }
  const xScaled = Number.isFinite(xRange)
    ? rows.map((r) => (r.x - xShift) / xRange)
    : rows.map((r) => r.x / Math.max(...rows.map((s) => Math.abs(s.x))));
  const scaledMean = xScaled.reduce((s, v) => s + v, 0) / n;
  const scaledSd = Math.sqrt(
    xScaled.reduce((s, v) => s + (v - scaledMean) * (v - scaledMean), 0) / n,
  );
  if (!(scaledSd > 0)) {
    return { ok: false, error: "Covariate x must not be constant." };
  }
  const xScaleFactor = Number.isFinite(xRange)
    ? xRange
    : Math.max(...rows.map((s) => Math.abs(s.x)));
  const xMean = Number.isFinite(xRange)
    ? xShift + scaledMean * xRange
    : scaledMean * xScaleFactor;
  const xSd = scaledSd * xScaleFactor;

  const logT = rows.map((r) => Math.log(r.time));
  const z = xScaled.map((v) => (v - scaledMean) / scaledSd);
  const d = rows.map((r) => r.event);

  const yMean = logT.reduce((s, v) => s + v, 0) / n;
  const sxy = logT.reduce((s, y, i) => s + (y - yMean) * z[i], 0);
  let b0 = yMean;
  let b1 = sxy / n;
  const residVar = logT.reduce((s, y, i) => {
    const r = y - (b0 + b1 * z[i]);
    return s + r * r;
  }, 0) / n;
  let logSig = Math.log(Math.max(0.1, (Math.sqrt(residVar) * Math.sqrt(3)) / Math.PI));

  function evalModel(tb0: number, tb1: number, tLogSig: number) {
    const sigma = Math.exp(tLogSig);
    const invSig = 1 / sigma;
    let ll = 0;
    const g = [0, 0, 0];
    const info = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (let i = 0; i < n; i++) {
      const ui = (logT[i] - (tb0 + tb1 * z[i])) * invSig;
      const di = d[i];
      const pi = sigmoid(ui);
      const qi = 1 - pi;
      // Includes the -d*log(t) Jacobian: this is the log-likelihood of the
      // observed times, not of log-times (constant wrt parameters, so the
      // gradient/Hessian below are unaffected, but logLik/AIC were wrong).
      ll += di * (ui - tLogSig - logT[i]) - (1 + di) * softplus(ui);

      // d ll / d u_i = di - (1+di) * pi
      const gu = di - (1 + di) * pi;
      // -d^2 ll / d u_i^2 = (1+di) * pi * qi
      const w = (1 + di) * pi * qi;

      const du_b0 = -invSig;
      const du_b1 = -z[i] * invSig;
      const du_ls = -ui;

      g[0] += gu * du_b0;
      g[1] += gu * du_b1;
      g[2] += gu * du_ls - di;

      // Exact negative Hessian: sum w * J^T J - sum gu * d^2 u
      const j = [du_b0, du_b1, du_ls];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          info[r][c] += w * j[r] * j[c];
        }
      }
      // d^2 u / (d b0 d logSig) = invSig, d^2 u / (d b1 d logSig) = z_i * invSig, d^2 u / d logSig^2 = ui
      info[0][2] -= gu * invSig;
      info[2][0] -= gu * invSig;
      info[1][2] -= gu * z[i] * invSig;
      info[2][1] -= gu * z[i] * invSig;
      info[2][2] -= gu * ui;
    }
    return { ll, g, info };
  }

  let cur = evalModel(b0, b1, logSig);
  let iterations = 0;
  for (let iter = 0; iter < 60; iter++) {
    iterations = iter + 1;
    const gradNorm = Math.max(Math.abs(cur.g[0]), Math.abs(cur.g[1]), Math.abs(cur.g[2]));
    if (gradNorm < 1e-8) break;

    let step: number[] | null = null;
    for (const damp of [0, 1e-6, 1e-4, 1e-2, 1e-1, 1, 10, 100, 1e3]) {
      const H = [
        [cur.info[0][0] + damp, cur.info[0][1], cur.info[0][2]],
        [cur.info[1][0], cur.info[1][1] + damp, cur.info[1][2]],
        [cur.info[2][0], cur.info[2][1], cur.info[2][2] + damp],
      ];
      const cand = solve3x3(H, cur.g);
      if (cand) {
        const dirDeriv = cand[0] * cur.g[0] + cand[1] * cur.g[1] + cand[2] * cur.g[2];
        if (dirDeriv > 0) {
          step = cand;
          break;
        }
      }
    }
    if (!step) {
      step = [cur.g[0], cur.g[1], cur.g[2]];
    }

    let alpha = 1;
    let accepted = false;
    while (alpha >= 1e-4) {
      const nb0 = b0 + alpha * step[0];
      const nb1 = b1 + alpha * step[1];
      const nls = Math.max(-8, Math.min(8, logSig + alpha * step[2]));
      const next = evalModel(nb0, nb1, nls);
      if (Number.isFinite(next.ll) && next.ll >= cur.ll - 1e-12) {
        b0 = nb0;
        b1 = nb1;
        logSig = nls;
        cur = next;
        accepted = true;
        break;
      }
      alpha *= 0.5;
    }
    if (!accepted) break;
    if (Math.max(Math.abs(alpha * step[0]), Math.abs(alpha * step[1]), Math.abs(alpha * step[2])) < 1e-9) {
      break;
    }
  }

  // Non-convergence / boundary sigma must not be reported as a fit: the
  // loop can exit via the iteration cap, a failed line search, or the
  // logSig clamp at +/-8 (near-deterministic log-times, shape capped at
  // e^8) with a large gradient still outstanding.
  const finalGrad = Math.max(Math.abs(cur.g[0]), Math.abs(cur.g[1]), Math.abs(cur.g[2]));
  if (!(finalGrad < 1e-6) || logSig <= -8 + 1e-12 || logSig >= 8 - 1e-12) {
    return {
      ok: false,
      error: "Log-logistic AFT did not converge (or sigma hit its boundary); check separation / near-deterministic times.",
    };
  }

  const cov = invert3x3(cur.info);
  if (!cov || !(cov[1][1] > 0) || !Number.isFinite(cur.ll)) {
    return { ok: false, error: "Log-logistic AFT information matrix is singular or did not converge." };
  }

  const sigma = Math.exp(logSig);
  const shape = 1 / sigma;
  const beta1 = b1 / xSd;
  const seBeta1 = Math.sqrt(cov[1][1]) / xSd;
  const beta0 = b0 - beta1 * xMean;
  const baselineMedian = Math.exp(beta0);
  // Cap AF/CI exponents (tiny-x units make beta1 legitimately huge and
  // exp(beta1) overflow); AF CI was also missing from the finite check.
  const expCap = (v: number) => Math.exp(Math.max(-50, Math.min(50, v)));
  const accelerationFactor = expCap(beta1);
  const afCiLow = expCap(beta1 - 1.95996398454 * seBeta1);
  const afCiHigh = expCap(beta1 + 1.95996398454 * seBeta1);
  const waldZ = beta1 / seBeta1;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(waldZ)))));
  const aic = -2 * cur.ll + 6;

  if (![beta0, beta1, seBeta1, shape, sigma, waldZ, pValue, baselineMedian, accelerationFactor, afCiLow, afCiHigh, aic].every(Number.isFinite)) {
    return { ok: false, error: "Log-logistic AFT produced non-finite parameter estimates." };
  }

  return {
    ok: true,
    n,
    events,
    beta0,
    beta1,
    seBeta1,
    shape,
    sigma,
    baselineMedian,
    accelerationFactor,
    afCiLow,
    afCiHigh,
    waldZ,
    pValue,
    logLik: cur.ll,
    aic,
    iterations,
    tableData: {
      columns: ["Parameter", "Estimate", "95% CI / Detail"],
      rows: [
        ["Intercept (β₀)", beta0.toFixed(4), `Baseline median = ${baselineMedian.toFixed(3)}`],
        ["Slope (β₁)", beta1.toFixed(4), `SE = ${seBeta1.toFixed(4)}`],
        ["Acceleration Factor (e^β₁)", accelerationFactor.toFixed(4), `[${afCiLow.toFixed(3)}, ${afCiHigh.toFixed(3)}]`],
        ["Shape (γ = 1/σ)", shape.toFixed(4), `σ = ${sigma.toFixed(4)}`],
        ["Wald z / p-value", waldZ.toFixed(3), pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)],
        ["Log-Likelihood / AIC", cur.ll.toFixed(2), `AIC = ${aic.toFixed(2)}`],
      ],
    },
  };
}
