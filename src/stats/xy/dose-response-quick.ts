// Pure 4PL Dose-Response EC50/IC50 & Hill-Slope Quick Fitter (Roadmap S2-25).
// Uses damped Levenberg-Marquardt in (bottom, top, logEC50, hill) space with numerical Jacobian CI.
import { centralTQuantile } from "../distributions";

export interface DoseResponsePoint {
  conc: number;
  response: number;
}

export interface FourPlFitResult {
  n: number;
  direction: "stimulation" | "inhibition";
  bottom: number;
  top: number;
  span: number;
  logEC50: number;
  ec50: number;
  pEC50: number;
  hillSlope: number;
  ec10: number;
  ec90: number;
  logEC50Se: number | null;
  logEC50CiLow: number | null;
  logEC50CiHigh: number | null;
  rSquared: number;
  /** sqrt(SSE / n). */
  rmse: number;
  /** sqrt(SSE / (n - 4)), the residual standard deviation. */
  residualSd: number;
  iterations: number;
  converged: boolean;
}

function eval4PL(p: readonly number[], logX: number): number {
  const [bottom, top, logEC50, hill] = p;
  const expo = Math.max(-50, Math.min(50, (logEC50! - logX) * hill!));
  return bottom! + (top! - bottom!) / (1 + 10 ** expo);
}

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(M[pivot]![col]!) < 1e-14) return null;
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    const div = M[col]![col]!;
    for (let c = col; c <= n; c++) M[col]![c] = M[col]![c]! / div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r]![col]!;
      for (let c = col; c <= n; c++) {
        M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
      }
    }
  }
  return M.map((row) => row[n]!);
}

function invertMatrix4x4(A: number[][]): number[][] | null {
  const n = 4;
  const M = A.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(M[pivot]![col]!) < 1e-14) return null;
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    const div = M[col]![col]!;
    for (let c = col; c < 2 * n; c++) M[col]![c] = M[col]![c]! / div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r]![col]!;
      for (let c = col; c < 2 * n; c++) {
        M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
      }
    }
  }
  return M.map((row) => row.slice(n));
}

function computeJacobian(p: readonly number[], logXs: readonly number[]): number[][] {
  const eps = 1e-6;
  return logXs.map((lx) => {
    const row = new Array<number>(4);
    for (let j = 0; j < 4; j++) {
      const h = eps * Math.max(1, Math.abs(p[j]!));
      const pPlus = [...p];
      const pMinus = [...p];
      pPlus[j] = pPlus[j]! + h;
      pMinus[j] = pMinus[j]! - h;
      row[j] = (eval4PL(pPlus, lx) - eval4PL(pMinus, lx)) / (2 * h);
    }
    return row;
  });
}

function sseOf(p: readonly number[], logXs: readonly number[], ys: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < logXs.length; i++) {
    const r = ys[i]! - eval4PL(p, logXs[i]!);
    sum += r * r;
  }
  return sum;
}

export function fitDoseResponse4PL(
  points: readonly DoseResponsePoint[],
  opts?: { useLogX?: boolean; alpha?: number },
): FourPlFitResult | { error: string } {
  if (points.length < 5) {
    return { error: "At least 5 dose-response points are required for 4PL fitting." };
  }
  const useLogX = opts?.useLogX ?? false;
  const alpha = opts?.alpha ?? 0.05;
  const logXs: number[] = [];
  const ys: number[] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.conc) || !Number.isFinite(pt.response)) {
      return { error: "All concentrations and responses must be finite numbers." };
    }
    if (!useLogX && pt.conc <= 0) {
      return { error: "Linear concentrations must be strictly positive (or enable log10 X mode)." };
    }
    logXs.push(useLogX ? pt.conc : Math.log10(pt.conc));
    ys.push(pt.response);
  }

  if (new Set(logXs).size < 4) {
    return {
      error: "At least 4 distinct concentrations are required for 4PL fitting (the curve is otherwise unidentifiable).",
    };
  }
  const order = logXs.map((x, i) => ({ x, y: ys[i]! })).sort((a, b) => a.x - b.x);
  const lowMean = (order[0]!.y + order[1]!.y) / 2;
  const highMean = (order[order.length - 1]!.y + order[order.length - 2]!.y) / 2;
  // Seed only: the reported direction comes from the fitted Hill sign
  // below, so noisy endpoints cannot mislabel the curve (sweep 176 A6).
  const seedDirection: "stimulation" | "inhibition" = highMean < lowMean ? "inhibition" : "stimulation";

  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (maxY - minY <= 1e-12) {
    return { error: "Response values are constant; cannot fit a 4PL curve." };
  }
  const midX = order[Math.floor(order.length / 2)]!.x;
  let params = [minY, maxY, midX, seedDirection === "inhibition" ? -1.0 : 1.0];
  let sse = sseOf(params, logXs, ys);
  let lambda = 1e-2;
  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < 150; iter++) {
    iterations = iter + 1;
    const J = computeJacobian(params, logXs);
    const JTJ = Array.from({ length: 4 }, () => new Array<number>(4).fill(0));
    const JTr = new Array<number>(4).fill(0);
    for (let i = 0; i < logXs.length; i++) {
      const r = ys[i]! - eval4PL(params, logXs[i]!);
      const ji = J[i]!;
      for (let a = 0; a < 4; a++) {
        JTr[a] = JTr[a]! + ji[a]! * r;
        for (let b = 0; b < 4; b++) {
          JTJ[a]![b] = JTJ[a]![b]! + ji[a]! * ji[b]!;
        }
      }
    }
    const A = JTJ.map((row, a) =>
      row.map((v, b) => (a === b ? v + lambda * Math.max(1e-6, Math.abs(v)) : v)),
    );
    const step = solveLinearSystem(A, JTr);
    if (!step) break;
    const candidate = params.map((v, j) => v + step[j]!);
    const candSse = sseOf(candidate, logXs, ys);
    if (Number.isFinite(candSse) && candSse < sse) {
      const relChange = (sse - candSse) / Math.max(1e-12, sse);
      params = candidate;
      sse = candSse;
      lambda = Math.max(1e-9, lambda * 0.3);
      if (relChange < 1e-10) {
        converged = true;
        break;
      }
    } else {
      lambda = Math.min(1e9, lambda * 5);
      if (lambda >= 1e9) {
        converged = sse < 1e-6;
        break;
      }
    }
  }

  let bottom = params[0]!;
  let top = params[1]!;
  const logEC50 = params[2]!;
  let hillSlope = params[3]!;
  // Normalize so bottom <= top
  if (bottom! > top!) {
    [bottom, top] = [top!, bottom!];
    hillSlope = -hillSlope!;
  }
  const n = points.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  const ssTot = ys.reduce((acc, y) => acc + (y - meanY) ** 2, 0);
  const rSquared = ssTot > 0 ? Math.max(0, 1 - sse / ssTot) : 1;
  const df = n - 4;
  const rmse = Math.sqrt(sse / n);
  const residualSd = Math.sqrt(sse / df);
  const direction: "stimulation" | "inhibition" = hillSlope! < 0 ? "inhibition" : "stimulation";

  // Covariance matrix (J^T J)^-1 * (sse / df) for logEC50 SE & 95% CI
  let logEC50Se: number | null = null;
  let logEC50CiLow: number | null = null;
  let logEC50CiHigh: number | null = null;
  const Jfinal = computeJacobian([bottom!, top!, logEC50!, hillSlope!], logXs);
  const JTJ = Array.from({ length: 4 }, () => new Array<number>(4).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        JTJ[a]![b] = JTJ[a]![b]! + Jfinal[i]![a]! * Jfinal[i]![b]!;
      }
    }
  }
  const inv = invertMatrix4x4(JTJ);
  if (inv && inv[2]![2]! >= 0) {
    const se = Math.sqrt(inv[2]![2]! * (sse / df));
    if (Number.isFinite(se)) {
      const tCrit = centralTQuantile(1 - alpha / 2, df);
      logEC50Se = se;
      logEC50CiLow = logEC50! - tCrit * se;
      logEC50CiHigh = logEC50! + tCrit * se;
    }
  }

  const absH = Math.max(1e-9, Math.abs(hillSlope!));
  const f10 = Math.log10(9) / absH; // shift from EC50 to EC10 / EC90
  const ec10 = 10 ** (logEC50! - f10);
  const ec90 = 10 ** (logEC50! + f10);

  return {
    n,
    direction,
    bottom: bottom!,
    top: top!,
    span: top! - bottom!,
    logEC50: logEC50!,
    ec50: 10 ** logEC50!,
    pEC50: -logEC50!,
    hillSlope: hillSlope!,
    ec10,
    ec90,
    logEC50Se,
    logEC50CiLow,
    logEC50CiHigh,
    rSquared,
    rmse,
    residualSd,
    iterations,
    converged,
  };
}
