// Pure drug combination synergy engine: HSA, Bliss, Loewe, and ZIP (Roadmap S2-4).
//
// Evaluates 2-drug dose-response matrices (row 0 = doseA=0, col 0 = doseB=0)
// on percentage inhibition scale [0, 100] (auto-converting viability via 100 - v).
// Zero external dependencies.

export interface SynergyInput {
  dosesA: readonly number[];
  dosesB: readonly number[];
  /** Matrix shaped [dosesA.length][dosesB.length], row 0 = drug A 0, col 0 = drug B 0. */
  matrix: readonly (readonly number[])[];
  responseType?: "inhibition" | "viability";
}

export interface SynergySummary {
  model: "bliss" | "hsa" | "loewe" | "zip";
  meanScore: number;
  maxScore: number;
  minScore: number;
  classification: "synergistic" | "additive" | "antagonistic";
  deltaMatrix: number[][];
  /** Sweep 173: true when the dose grid cannot identify this model
   *  (Loewe/ZIP need >= 3 positive doses of each drug to fit a Hill
   *  curve); the scores are then not interpretable. */
  unidentifiable?: boolean;
}

export interface DrugSynergyResult {
  bliss: SynergySummary;
  hsa: SynergySummary;
  loewe: SynergySummary;
  zip: SynergySummary;
  inhibitionMatrix: number[][];
  notes: string[];
}

interface HillFit {
  eMin: number;
  eMax: number;
  ec50: number;
  hill: number;
}

const hillEval = (d: number, f: HillFit): number => {
  if (d <= 0) return f.eMin;
  const r = Math.pow(d / f.ec50, f.hill);
  return f.eMin + (f.eMax - f.eMin) * (r / (1 + r));
};

/** Inverse Hill: returns dose producing response `e`, or Infinity if unreachable. */
const hillInv = (e: number, f: HillFit): number => {
  if (f.eMax <= f.eMin + 1e-12) return Infinity;
  if (e <= f.eMin) return 0;
  if (e >= f.eMax) return Infinity;
  const frac = (e - f.eMin) / (f.eMax - e);
  return f.ec50 * Math.pow(frac, 1 / f.hill);
};

/** Fit a bounded 4PL/Hill curve via grid search + coordinate refinement. */
function fitHill(doses: readonly number[], responses: readonly number[]): HillFit {
  const pos = doses.map((d, i) => ({ d, y: responses[i]! })).filter((p) => p.d > 0);
  const eMin = responses[0] ?? 0;
  const maxObs = Math.max(eMin + 1, ...responses);
  const eMax = Math.min(100, maxObs > 95 ? 100 : maxObs);
  if (pos.length < 2) {
    return { eMin, eMax, ec50: pos[0]?.d ?? 1, hill: 1 };
  }

  const minD = Math.min(...pos.map((p) => p.d));
  const maxD = Math.max(...pos.map((p) => p.d));
  const logMin = Math.log10(minD) - 1;
  const logMax = Math.log10(maxD) + 1;

  const loss = (ec50: number, hill: number, emax: number) => {
    let s = 0;
    const f = { eMin, eMax: emax, ec50, hill };
    for (const p of pos) {
      const err = hillEval(p.d, f) - p.y;
      s += err * err;
    }
    return s;
  };

  let bestEc50 = Math.pow(10, (logMin + logMax) / 2);
  let bestHill = 1;
  let bestEmax = eMax;
  let bestLoss = Infinity;

  const emaxCandidates = Array.from(new Set([eMax, 100, Math.min(100, maxObs + 10)]));
  for (const em of emaxCandidates) {
    for (let i = 0; i <= 24; i++) {
      const ec50 = Math.pow(10, logMin + ((logMax - logMin) * i) / 24);
      for (const h of [0.5, 0.75, 1, 1.5, 2, 3, 4]) {
        const l = loss(ec50, h, em);
        if (l < bestLoss) {
          bestLoss = l;
          bestEc50 = ec50;
          bestHill = h;
          bestEmax = em;
        }
      }
    }
  }

  let logStep = (logMax - logMin) / 24;
  let hStep = 0.5;
  let eStep = 5;
  for (let iter = 0; iter < 18; iter++) {
    for (const dir of [-1, 1]) {
      const candEc = Math.pow(10, Math.log10(bestEc50) + dir * logStep);
      const l = loss(candEc, bestHill, bestEmax);
      if (l < bestLoss) {
        bestLoss = l;
        bestEc50 = candEc;
      }
    }
    for (const dir of [-1, 1]) {
      const candH = Math.max(0.2, Math.min(8, bestHill + dir * hStep));
      const l = loss(bestEc50, candH, bestEmax);
      if (l < bestLoss) {
        bestLoss = l;
        bestHill = candH;
      }
    }
    for (const dir of [-1, 1]) {
      const candE = Math.max(eMin + 1, Math.min(100, bestEmax + dir * eStep));
      const l = loss(bestEc50, bestHill, candE);
      if (l < bestLoss) {
        bestLoss = l;
        bestEmax = candE;
      }
    }
    logStep *= 0.65;
    hStep *= 0.65;
    eStep *= 0.65;
  }

  return { eMin, eMax: bestEmax, ec50: bestEc50, hill: bestHill };
}

/** Solve Loewe additivity equation a/E_A^-1(E) + b/E_B^-1(E) = 1 via bisection. */
function solveLoeweExpected(a: number, b: number, fitA: HillFit, fitB: HillFit): number {
  if (a <= 0 && b <= 0) return Math.min(fitA.eMin, fitB.eMin);
  if (a <= 0) return hillEval(b, fitB);
  if (b <= 0) return hillEval(a, fitA);

  const loInit = Math.max(hillEval(a, fitA), hillEval(b, fitB));
  const hiInit = Math.max(fitA.eMax, fitB.eMax);
  if (loInit >= hiInit - 1e-12) return loInit;

  let lo = loInit;
  let hi = hiInit;
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    const da = hillInv(mid, fitA);
    const db = hillInv(mid, fitB);
    const ci = (Number.isFinite(da) && da > 0 ? a / da : 0) + (Number.isFinite(db) && db > 0 ? b / db : 0);
    if (ci > 1) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-9) break;
  }
  return 0.5 * (lo + hi);
}

function summarize(
  model: SynergySummary["model"],
  deltaMatrix: number[][],
  unidentifiable = false,
): SynergySummary {
  const combo: number[] = [];
  for (let i = 1; i < deltaMatrix.length; i++) {
    for (let j = 1; j < deltaMatrix[i]!.length; j++) {
      combo.push(deltaMatrix[i]![j]!);
    }
  }
  const meanScore = combo.reduce((s, v) => s + v, 0) / combo.length;
  const maxScore = Math.max(...combo);
  const minScore = Math.min(...combo);
  const classification =
    meanScore > 10 ? "synergistic" : meanScore < -10 ? "antagonistic" : "additive";
  return {
    model,
    meanScore,
    maxScore,
    minScore,
    classification,
    deltaMatrix,
    ...(unidentifiable ? { unidentifiable: true } : {}),
  };
}

function checkDoses(doses: readonly number[], label: string): string | null {
  if (doses.length < 2) return `${label} requires at least 2 doses (including 0).`;
  if (doses[0] !== 0) return `${label} must start at 0 (monotherapy control).`;
  for (let i = 0; i < doses.length; i++) {
    if (!Number.isFinite(doses[i]!) || doses[i]! < 0) {
      return `${label} contains an invalid dose at index ${i}.`;
    }
    if (i > 0 && doses[i]! <= doses[i - 1]!) {
      return `${label} must be strictly increasing.`;
    }
  }
  return null;
}

/** Evaluate HSA, Bliss, Loewe, and ZIP synergy scores on a 2-drug dose matrix. */
export function computeDrugSynergy(input: SynergyInput): DrugSynergyResult | { error: string } {
  const errA = checkDoses(input.dosesA, "dosesA");
  if (errA) return { error: errA };
  const errB = checkDoses(input.dosesB, "dosesB");
  if (errB) return { error: errB };

  const nA = input.dosesA.length;
  const nB = input.dosesB.length;
  if (input.matrix.length !== nA || input.matrix.some((r) => r.length !== nB)) {
    return { error: `matrix dimensions must match [${nA}][${nB}].` };
  }

  if (
    input.responseType !== undefined &&
    input.responseType !== "inhibition" &&
    input.responseType !== "viability"
  ) {
    return { error: `Unknown responseType "${String(input.responseType)}".` };
  }
  const isViability = input.responseType === "viability";
  const inh: number[][] = [];
  for (let i = 0; i < nA; i++) {
    const row: number[] = [];
    for (let j = 0; j < nB; j++) {
      const v = input.matrix[i]![j]!;
      if (!Number.isFinite(v)) {
        return { error: `Non-finite matrix entry at [${i}, ${j}].` };
      }
      // Sweep 173: responses are percentages; values outside [0, 100]
      // (on either the inhibition or the viability scale) fed Bliss/
      // ZIP expectations outside the percentage scale silently.
      if (v < 0 || v > 100) {
        return {
          error: `Matrix entry at [${i}, ${j}] (${v}) is outside the [0, 100] percentage scale.`,
        };
      }
      row.push(isViability ? 100 - v : v);
    }
    inh.push(row);
  }
  // Sweep 173: a nonzero no-drug control is double-counted by Bliss
  // (EA and EB both already contain it) and by the ZIP fitted curves
  // (eMin = control). SynergyFinder-style inputs are baseline-
  // corrected to a zero control; normalization here would be
  // ambiguous (subtract vs rescale), so refuse rather than guess.
  if (Math.abs(inh[0]![0]!) > 1e-9) {
    return {
      error:
        `No-drug control response must be 0 on the inhibition scale (got ${inh[0]![0]}); ` +
        `baseline-correct the matrix before computing synergy.`,
    };
  }
  const posDosesA = input.dosesA.filter((d) => d > 0).length;
  const posDosesB = input.dosesB.filter((d) => d > 0).length;
  const hillUnidentifiable = posDosesA < 3 || posDosesB < 3;
  const notes: string[] = [];
  if (hillUnidentifiable) {
    notes.push(
      `Loewe and ZIP are unidentifiable with ${posDosesA} / ${posDosesB} positive doses ` +
        `(>= 3 positive doses of each drug are needed to fit a Hill curve); ` +
        `their scores are flagged unidentifiable and must not be interpreted.`,
    );
  }

  const monoA = inh.map((r) => r[0]!);
  const monoB = inh[0]!;
  const fitA = fitHill(input.dosesA, monoA);
  const fitB = fitHill(input.dosesB, monoB);

  const blissDelta: number[][] = [];
  const hsaDelta: number[][] = [];
  const loeweDelta: number[][] = [];
  const zipDelta: number[][] = [];

  for (let i = 0; i < nA; i++) {
    const bRow: number[] = [];
    const hRow: number[] = [];
    const lRow: number[] = [];
    const zRow: number[] = [];
    const ea = monoA[i]!;
    const da = input.dosesA[i]!;
    const fA = hillEval(da, fitA) / 100;

    for (let j = 0; j < nB; j++) {
      const obs = inh[i]![j]!;
      const eb = monoB[j]!;
      const db = input.dosesB[j]!;
      const fB = hillEval(db, fitB) / 100;

      // 1. HSA: observed - max(EA, EB)
      const hsaExp = Math.max(ea, eb);
      hRow.push(i === 0 || j === 0 ? 0 : obs - hsaExp);

      // 2. Bliss independence: observed - (EA + EB - EA*EB/100)
      const blissExp = ea + eb - (ea * eb) / 100;
      bRow.push(i === 0 || j === 0 ? 0 : obs - blissExp);

      // 3. Loewe additivity
      const loeweExp = solveLoeweExpected(da, db, fitA, fitB);
      lRow.push(i === 0 || j === 0 ? 0 : obs - loeweExp);

      // 4. ZIP (zero-interaction potency delta against Bliss of fitted Hill curves)
      const zipExp = (fA + fB - fA * fB) * 100;
      zRow.push(i === 0 || j === 0 ? 0 : obs - zipExp);
    }

    blissDelta.push(bRow);
    hsaDelta.push(hRow);
    loeweDelta.push(lRow);
    zipDelta.push(zRow);
  }

  return {
    bliss: summarize("bliss", blissDelta),
    hsa: summarize("hsa", hsaDelta),
    loewe: summarize("loewe", loeweDelta, hillUnidentifiable),
    zip: summarize("zip", zipDelta, hillUnidentifiable),
    inhibitionMatrix: inh,
    notes,
  };
}
