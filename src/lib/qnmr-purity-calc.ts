// qNMR Purity, Anhydrous Potency & Ernst/Relaxation Delay Calculator (Roadmap D4-56).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type QnmrPurityResult =
  | {
      ok: true;
      purityPct: number;
      molarRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeQnmrPurity(input: {
  ix: number;
  istd: number;
  nX: number;
  nStd: number;
  mwX: number;
  mwStd: number;
  massXMg: number;
  massStdMg: number;
  purityStdPct: number;
}): QnmrPurityResult {
  const { ix, istd, nX, nStd, mwX, mwStd, massXMg, massStdMg, purityStdPct } = input;
  const vals = [ix, istd, nX, nStd, mwX, mwStd, massXMg, massStdMg, purityStdPct];
  if (!vals.every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All qNMR integrals, proton counts, MWs, masses, and standard purity must be finite and > 0." };
  }
  if (purityStdPct > 100) {
    return { ok: false, error: "Standard purity must be ≤ 100%." };
  }
  if (!Number.isInteger(nX) || !Number.isInteger(nStd)) {
    return { ok: false, error: "Proton counts N_x and N_std must be positive integers." };
  }
  const molarRatio = (ix / nX) / (istd / nStd);
  const purityPct = molarRatio * (mwX / mwStd) * (massStdMg / massXMg) * purityStdPct;
  if (!Number.isFinite(molarRatio) || !Number.isFinite(purityPct)) {
    return { ok: false, error: "qNMR result is out of range (overflow); check integral/mass magnitudes." };
  }
  if (purityPct > 100) {
    // A w/w purity above 100% is physically impossible; exporting it
    // silently manufactures a purity. It signals inconsistent
    // integrals, proton counts, MWs, or masses.
    return { ok: false, error: `Computed qNMR purity (${purityPct.toFixed(2)}%) exceeds 100% w/w; check integrals, proton counts, MWs, and masses.` };
  }

  return {
    ok: true,
    purityPct,
    molarRatio,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["qNMR purity (as-is)", purityPct.toFixed(2), "% w/w"],
        ["Molar ratio (X / Std)", molarRatio.toFixed(4), "mol/mol"],
        ["Standard purity", purityStdPct.toFixed(2), "%"],
      ],
    },
  };
}

export type QnmrPotencyResult =
  | {
      ok: true;
      anhydrousPct: number;
      weighMg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeQnmrPotency(input: {
  asIsPct: number;
  waterPct: number;
  solventPct: number;
  targetActiveMg: number;
}): QnmrPotencyResult {
  const { asIsPct, waterPct, solventPct, targetActiveMg } = input;
  if (![asIsPct, waterPct, solventPct, targetActiveMg].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All potency inputs must be finite numbers." };
  }
  if (asIsPct <= 0 || asIsPct > 100 || targetActiveMg <= 0) {
    return { ok: false, error: "As-is purity must be in (0, 100]% and target active mass > 0 mg." };
  }
  if (waterPct < 0 || solventPct < 0 || waterPct + solventPct >= 100) {
    return { ok: false, error: "Water and solvent % must be ≥ 0 and sum to < 100%." };
  }
  const anhydrousPct = asIsPct / (1 - (waterPct + solventPct) / 100);
  const weighMg = targetActiveMg / (asIsPct / 100);
  if (!Number.isFinite(anhydrousPct) || !Number.isFinite(weighMg)) {
    return { ok: false, error: "Potency result is out of range (overflow); check input magnitudes." };
  }
  if (anhydrousPct > 100) {
    // as-is purity plus volatiles cannot exceed 100% of the sample mass.
    return { ok: false, error: `Anhydrous purity (${anhydrousPct.toFixed(2)}%) exceeds 100%: as-is purity + water + solvent must be ≤ 100%.` };
  }

  return {
    ok: true,
    anhydrousPct,
    weighMg,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Anhydrous/solvent-free purity", anhydrousPct.toFixed(2), "%"],
        ["Weigh-out mass needed", weighMg.toFixed(3), "mg"],
        ["Volatiles (water + solvent)", (waterPct + solventPct).toFixed(2), "%"],
      ],
    },
  };
}

export type QnmrRelaxationResult =
  | {
      ok: true;
      ernstDeg: number;
      recoveryPct: number;
      delay5T1Sec: number;
      delay7T1Sec: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeQnmrRelaxation(input: {
  t1Sec: number;
  trSec: number;
  d1Sec: number;
}): QnmrRelaxationResult {
  const { t1Sec, trSec, d1Sec } = input;
  if (![t1Sec, trSec, d1Sec].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "T1, TR, and d1 must be finite numbers." };
  }
  if (t1Sec <= 0 || trSec <= 0 || d1Sec < 0) {
    return { ok: false, error: "T1 > 0, TR > 0, and d1 ≥ 0 seconds are required." };
  }
  if (d1Sec > trSec) {
    // Repetition time TR = acquisition time + relaxation delay d1, so
    // d1 cannot exceed TR; the old defaults (TR 5 s, d1 15 s) claimed
    // 99.3% recovery inside a 5 s repetition.
    return { ok: false, error: "Relaxation delay d1 cannot exceed repetition time TR (TR = acquisition + d1)." };
  }
  const ernstDeg = (180 / Math.PI) * Math.acos(Math.exp(-trSec / t1Sec));
  const recoveryPct = 100 * (1 - Math.exp(-d1Sec / t1Sec));
  const delay5T1Sec = 5 * t1Sec;
  const delay7T1Sec = 7 * t1Sec;
  if (![ernstDeg, recoveryPct, delay5T1Sec, delay7T1Sec].every(Number.isFinite)) {
    return { ok: false, error: "Relaxation result is out of range (overflow); check T1 magnitude." };
  }

  return {
    ok: true,
    ernstDeg,
    recoveryPct,
    delay5T1Sec,
    delay7T1Sec,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Ernst angle", ernstDeg.toFixed(1), "deg"],
        ["Recovery at d1", recoveryPct.toFixed(2), "%"],
        ["Recommended 5×T1 (99.3%)", delay5T1Sec.toFixed(1), "s"],
        ["Recommended 7×T1 (99.9%)", delay7T1Sec.toFixed(1), "s"],
      ],
    },
  };
}
