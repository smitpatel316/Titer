// Pure Michaelis-Menten & Allosteric Hill enzyme kinetics analyzer (Roadmap S2-11).
// Fits both models via damped Levenberg-Marquardt in log-parameter space (so Vmax,
// Km, and Hill h stay strictly positive) and compares them by small-sample AICc.
// Zero external dependencies.

export interface KineticsPoint {
  substrate: number;
  velocity: number;
}

export interface KineticsFitSummary {
  model: "michaelis-menten" | "hill";
  vmax: number;
  km: number;
  hillCoeff: number;
  rSquared: number;
  sse: number;
  aicc: number | null;
  kcat: number | null;
  catalyticEfficiency: number | null;
}

export interface KineticsComparisonResult {
  n: number;
  michaelisMenten: KineticsFitSummary;
  hill: KineticsFitSummary;
  preferredModel: "michaelis-menten" | "hill";
  deltaAicc: number | null;
  lineweaverBurk: { invS: number; invV: number }[];
  eadieHofstee: { vOverS: number; v: number }[];
}

const evalMm = (s: number, vmax: number, km: number): number =>
  s <= 0 ? 0 : (vmax * s) / (km + s);

const evalHill = (s: number, vmax: number, khalf: number, h: number): number => {
  if (s <= 0) return 0;
  const sh = Math.pow(s, h);
  const kh = Math.pow(khalf, h);
  const denom = kh + sh;
  return denom > 0 && Number.isFinite(sh) && Number.isFinite(kh)
    ? (vmax * sh) / denom
    : s >= khalf
      ? vmax
      : 0;
};

function solveNxN(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(m[pivot]![col]!) < 1e-18) return null;
    if (pivot !== col) {
      const tmp = m[col]!;
      m[col] = m[pivot]!;
      m[pivot] = tmp;
    }
    const pv = m[col]![col]!;
    for (let r = col + 1; r < n; r++) {
      const f = m[r]![col]! / pv;
      for (let c = col; c <= n; c++) m[r]![c] = m[r]![c]! - f * m[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = m[i]![n]!;
    for (let j = i + 1; j < n; j++) sum -= m[i]![j]! * x[j]!;
    x[i] = sum / m[i]![i]!;
  }
  return x.every(Number.isFinite) ? x : null;
}

function fitLmLogSpace(
  pts: readonly KineticsPoint[],
  initTheta: number[],
  evalFn: (s: number, theta: number[]) => number,
  // Per-parameter |log-parameter| clamp, scaled to the data (below) so
  // a Vmax/Km above e^20 is not silently capped (sweep 176 A13).
  bounds: readonly number[],
): { theta: number[]; sse: number } {
  let theta = [...initTheta];
  const k = theta.length;
  const sseOf = (t: number[]) => {
    let s = 0;
    for (const p of pts) {
      const err = p.velocity - evalFn(p.substrate, t);
      s += err * err;
    }
    return s;
  };
  let curSse = sseOf(theta);
  let lambda = 1e-3;
  const n = pts.length;

  for (let iter = 0; iter < 150; iter++) {
    const r = pts.map((p) => p.velocity - evalFn(p.substrate, theta));
    const J: number[][] = Array.from({ length: n }, () => new Array<number>(k).fill(0));
    for (let j = 0; j < k; j++) {
      const eps = 1e-6;
      const tp = [...theta];
      tp[j] = tp[j]! + eps;
      for (let i = 0; i < n; i++) {
        J[i]![j] = (evalFn(pts[i]!.substrate, tp) - evalFn(pts[i]!.substrate, theta)) / eps;
      }
    }
    const JtJ = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    const Jtr = new Array<number>(k).fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) {
        Jtr[j] = Jtr[j]! + J[i]![j]! * r[i]!;
        for (let m = 0; m < k; m++) {
          JtJ[j]![m] = JtJ[j]![m]! + J[i]![j]! * J[i]![m]!;
        }
      }
    }
    const damped = JtJ.map((row, j) =>
      row.map((val, m) => (j === m ? val + lambda * Math.max(val, 1e-6) : val)),
    );
    const step = solveNxN(damped, Jtr);
    if (!step) break;

    const cand = theta.map((v, j) =>
      Math.max(-bounds[j]!, Math.min(bounds[j]!, v + step[j]!)),
    );
    const candSse = sseOf(cand);
    if (Number.isFinite(candSse) && candSse < curSse) {
      const delta = curSse - candSse;
      theta = cand;
      curSse = candSse;
      lambda = Math.max(1e-12, lambda / 5);
      if (delta <= 1e-15 * Math.max(1, curSse)) break;
    } else {
      lambda = Math.min(1e12, lambda * 10);
      if (lambda >= 1e12) break;
    }
  }
  return { theta, sse: curSse };
}

function computeAicc(n: number, kParams: number, sse: number): number | null {
  const k = kParams + 1; // +1 for residual variance
  if (n <= k + 1) return null;
  const effSse = Math.max(sse, 1e-24);
  return n * Math.log(effSse / n) + 2 * k + (2 * k * (k + 1)) / (n - k - 1);
}

export function analyzeEnzymeKinetics(
  points: readonly KineticsPoint[],
  opts?: { enzymeConc?: number },
): KineticsComparisonResult | { error: string } {
  const valid = points.filter(
    (p) =>
      typeof p.substrate === "number" &&
      Number.isFinite(p.substrate) &&
      typeof p.velocity === "number" &&
      Number.isFinite(p.velocity),
  );
  if (valid.length < 4) {
    return { error: "At least 4 finite (substrate, velocity) points are required." };
  }
  if (valid.some((p) => p.substrate < 0)) {
    return { error: "Substrate concentration must be >= 0." };
  }
  if (valid.some((p) => p.velocity < 0)) {
    return { error: "Reaction velocity must be >= 0." };
  }
  const posS = valid.filter((p) => p.substrate > 0).map((p) => p.substrate).sort((a, b) => a - b);
  const posV = valid.filter((p) => p.velocity > 0).map((p) => p.velocity);
  if (posS.length < 3 || posV.length < 2) {
    return { error: "At least 3 strictly positive [S] points and 2 positive velocity points are required." };
  }

  const vMean = valid.reduce((a, b) => a + b.velocity, 0) / valid.length;
  const sst = valid.reduce((a, b) => a + (b.velocity - vMean) ** 2, 0);
  const vMaxGuess = Math.max(...posV) * 1.15;
  const kmGuess = posS[Math.floor(posS.length / 2)]!;
  // Log-parameter clamp relative to the data scale: at least the old
  // +/-20, widened past the largest/smallest positive velocity and
  // substrate magnitudes so large- (or tiny-) scale data can fit.
  let scaleBound = 20;
  for (const scale of [Math.max(...posV), Math.max(...posS), Math.min(...posV), Math.min(...posS)]) {
    if (scale > 0 && Number.isFinite(scale)) {
      scaleBound = Math.max(scaleBound, Math.abs(Math.log(scale)) + 10);
    }
  }
  scaleBound = Math.min(scaleBound, 100);

  // Fit Michaelis-Menten (ln Vmax, ln Km)
  const mmEval = (s: number, t: number[]) => evalMm(s, Math.exp(t[0]!), Math.exp(t[1]!));
  const mmBest = fitLmLogSpace(valid, [Math.log(vMaxGuess), Math.log(kmGuess)], mmEval, [
    scaleBound,
    scaleBound,
  ]);
  const mmVmax = Math.exp(mmBest.theta[0]!);
  const mmKm = Math.exp(mmBest.theta[1]!);

  // Fit Allosteric Hill (ln Vmax, ln Khalf, ln h) with multi-start hill slope
  const hillEval = (s: number, t: number[]) =>
    evalHill(s, Math.exp(t[0]!), Math.exp(t[1]!), Math.exp(t[2]!));
  const hillStarts = [
    [Math.log(mmVmax), Math.log(mmKm), Math.log(1.0)],
    [Math.log(vMaxGuess), Math.log(kmGuess), Math.log(2.5)],
    [Math.log(vMaxGuess), Math.log(kmGuess), Math.log(0.6)],
  ];
  const hillBounds = [scaleBound, scaleBound, 20];
  let hillBest = fitLmLogSpace(valid, hillStarts[0]!, hillEval, hillBounds);
  for (let i = 1; i < hillStarts.length; i++) {
    const cand = fitLmLogSpace(valid, hillStarts[i]!, hillEval, hillBounds);
    if (cand.sse < hillBest.sse) hillBest = cand;
  }
  const hVmax = Math.exp(hillBest.theta[0]!);
  const hKm = Math.exp(hillBest.theta[1]!);
  const hCoeff = Math.exp(hillBest.theta[2]!);

  const eConc = opts?.enzymeConc;
  const hasE = typeof eConc === "number" && Number.isFinite(eConc) && eConc > 0;

  const mmAicc = computeAicc(valid.length, 2, mmBest.sse);
  const hillAicc = computeAicc(valid.length, 3, hillBest.sse);

  const michaelisMenten: KineticsFitSummary = {
    model: "michaelis-menten",
    vmax: mmVmax,
    km: mmKm,
    hillCoeff: 1,
    rSquared: sst > 0 ? Math.max(0, 1 - mmBest.sse / sst) : 1,
    sse: mmBest.sse,
    aicc: mmAicc,
    kcat: hasE ? mmVmax / eConc! : null,
    catalyticEfficiency: hasE ? mmVmax / eConc! / mmKm : null,
  };

  const hill: KineticsFitSummary = {
    model: "hill",
    vmax: hVmax,
    km: hKm,
    hillCoeff: hCoeff,
    rSquared: sst > 0 ? Math.max(0, 1 - hillBest.sse / sst) : 1,
    sse: hillBest.sse,
    aicc: hillAicc,
    kcat: hasE ? hVmax / eConc! : null,
    catalyticEfficiency: hasE ? hVmax / eConc! / hKm : null,
  };

  const deltaAicc =
    mmAicc !== null && hillAicc !== null ? mmAicc - hillAicc : null;
  const preferredModel: "michaelis-menten" | "hill" =
    deltaAicc !== null && deltaAicc > 2 ? "hill" : "michaelis-menten";

  const transformPts = valid.filter((p) => p.substrate > 0 && p.velocity > 0);
  const lineweaverBurk = transformPts.map((p) => ({
    invS: 1 / p.substrate,
    invV: 1 / p.velocity,
  }));
  const eadieHofstee = transformPts.map((p) => ({
    vOverS: p.velocity / p.substrate,
    v: p.velocity,
  }));

  return {
    n: valid.length,
    michaelisMenten,
    hill,
    preferredModel,
    deltaAicc,
    lineweaverBurk,
    eadieHofstee,
  };
}
