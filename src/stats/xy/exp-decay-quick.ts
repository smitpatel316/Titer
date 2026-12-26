// Pure One-Phase Exponential Decay & Half-Life Quick Fitter (Roadmap S2-41).
// Damped Levenberg-Marquardt in (y0, logK, [plateau]) space so rate constant k stays strictly positive.
import { centralTQuantile } from "../distributions";

export interface DecayPoint {
  time: number;
  value: number;
}

export interface ExpDecayFitResult {
  n: number;
  fixPlateauZero: boolean;
  y0: number;
  plateau: number;
  span: number;
  k: number;
  halfLife: number;
  tau: number;
  aucZeroInf: number | null;
  kCiLow: number | null;
  kCiHigh: number | null;
  halfLifeCiLow: number | null;
  halfLifeCiHigh: number | null;
  rSquared: number;
  rmse: number;
  iterations: number;
  converged: boolean;
}

function solveLinear(A: number[][], b: number[]): number[] | null {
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
      for (let c = col; c <= n; c++) M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
    }
  }
  return M.map((row) => row[n]!);
}

function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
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
      for (let c = col; c < 2 * n; c++) M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
    }
  }
  return M.map((row) => row.slice(n));
}

export function fitExponentialDecay(
  points: readonly DecayPoint[],
  opts?: { fixPlateauZero?: boolean; alpha?: number },
): ExpDecayFitResult | { error: string } {
  const fixPlateauZero = opts?.fixPlateauZero ?? false;
  const alpha = opts?.alpha ?? 0.05;
  const minPts = fixPlateauZero ? 3 : 4;
  if (points.length < minPts) {
    return { error: `At least ${minPts} points are required for one-phase exponential decay.` };
  }
  if (points.some((p) => !Number.isFinite(p.time) || !Number.isFinite(p.value))) {
    return { error: "All time and value entries must be finite numbers." };
  }
  const distinctT = new Set(points.map((p) => p.time));
  if (distinctT.size < 3) {
    return { error: "At least 3 distinct timepoints are required." };
  }

  const sorted = [...points].sort((a, b) => a.time - b.time);
  const tMin = sorted[0]!.time;
  const tMax = sorted[sorted.length - 1]!.time;
  const tSpan = Math.max(1e-9, tMax - tMin);
  const yStart = sorted[0]!.value;
  const yEnd = sorted[sorted.length - 1]!.value;
  const initPlateau = fixPlateauZero ? 0 : yEnd;
  const initY0 = yStart;
  const initK = Math.max(1e-4, Math.LN2 / (0.3 * tSpan));

  let params = fixPlateauZero ? [initY0, Math.log(initK)] : [initY0, Math.log(initK), initPlateau];
  const pCount = params.length;

  const evalFn = (p: readonly number[], t: number) => {
    const k = Math.exp(Math.max(-30, Math.min(30, p[1]!)));
    const plat = fixPlateauZero ? 0 : p[2]!;
    return plat + (p[0]! - plat) * Math.exp(-k * t);
  };
  const sseOf = (p: readonly number[]) =>
    points.reduce((acc, pt) => acc + (pt.value - evalFn(p, pt.time)) ** 2, 0);
  const jacobian = (p: readonly number[]) => {
    const eps = 1e-6;
    return points.map((pt) => {
      const row = new Array<number>(pCount);
      for (let j = 0; j < pCount; j++) {
        const h = eps * Math.max(1, Math.abs(p[j]!));
        const pp = [...p];
        const pm = [...p];
        pp[j] = pp[j]! + h;
        pm[j] = pm[j]! - h;
        row[j] = (evalFn(pp, pt.time) - evalFn(pm, pt.time)) / (2 * h);
      }
      return row;
    });
  };

  let sse = sseOf(params);
  let lambda = 1e-2;
  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < 150; iter++) {
    iterations = iter + 1;
    const J = jacobian(params);
    const JTJ = Array.from({ length: pCount }, () => new Array<number>(pCount).fill(0));
    const JTr = new Array<number>(pCount).fill(0);
    for (let i = 0; i < points.length; i++) {
      const r = points[i]!.value - evalFn(params, points[i]!.time);
      for (let a = 0; a < pCount; a++) {
        JTr[a] = JTr[a]! + J[i]![a]! * r;
        for (let b = 0; b < pCount; b++) {
          JTJ[a]![b] = JTJ[a]![b]! + J[i]![a]! * J[i]![b]!;
        }
      }
    }
    const A = JTJ.map((row, a) =>
      row.map((v, b) => (a === b ? v + lambda * Math.max(1e-6, Math.abs(v)) : v)),
    );
    const step = solveLinear(A, JTr);
    if (!step) break;
    const cand = params.map((v, j) => v + step[j]!);
    const candSse = sseOf(cand);
    if (Number.isFinite(candSse) && candSse < sse) {
      const rel = (sse - candSse) / Math.max(1e-12, sse);
      params = cand;
      sse = candSse;
      lambda = Math.max(1e-9, lambda * 0.3);
      if (rel < 1e-10) {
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

  const y0 = params[0]!;
  const logK = params[1]!;
  const plateau = fixPlateauZero ? 0 : params[2]!;
  const k = Math.exp(logK);
  const halfLife = Math.LN2 / k;
  const tau = 1 / k;
  const span = y0 - plateau;
  const n = points.length;
  const df = n - pCount;
  const meanY = points.reduce((a, p) => a + p.value, 0) / n;
  const ssTot = points.reduce((a, p) => a + (p.value - meanY) ** 2, 0);
  const rSquared = ssTot > 0 ? Math.max(0, 1 - sse / ssTot) : 1;
  const rmse = Math.sqrt(sse / df);

  let kCiLow: number | null = null;
  let kCiHigh: number | null = null;
  let halfLifeCiLow: number | null = null;
  let halfLifeCiHigh: number | null = null;

  const Jf = jacobian(params);
  const JTJ = Array.from({ length: pCount }, () => new Array<number>(pCount).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < pCount; a++) {
      for (let b = 0; b < pCount; b++) {
        JTJ[a]![b] = JTJ[a]![b]! + Jf[i]![a]! * Jf[i]![b]!;
      }
    }
  }
  const inv = invertMatrix(JTJ);
  if (inv && inv[1]![1]! >= 0) {
    const seLogK = Math.sqrt(inv[1]![1]! * (sse / df));
    if (Number.isFinite(seLogK)) {
      const tCrit = centralTQuantile(1 - alpha / 2, df);
      kCiLow = Math.exp(logK - tCrit * seLogK);
      kCiHigh = Math.exp(logK + tCrit * seLogK);
      halfLifeCiLow = Math.LN2 / kCiHigh;
      halfLifeCiHigh = Math.LN2 / kCiLow;
    }
  }

  return {
    n,
    fixPlateauZero,
    y0,
    plateau,
    span,
    k,
    halfLife,
    tau,
    aucZeroInf: fixPlateauZero ? y0 / k : null,
    kCiLow,
    kCiHigh,
    halfLifeCiLow,
    halfLifeCiHigh,
    rSquared,
    rmse,
    iterations,
    converged,
  };
}
