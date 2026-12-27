// Group-Sequential Interim Boundaries & Conditional Power (Roadmap S2-63).
import { normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type AlphaSpendingFn = "obf" | "pocock" | "haybittle-peto";

export interface InterimLookInput {
  fraction: number;
  observedZ: number;
  driftTheta?: number;
}

export interface GroupSequentialInput {
  fractions: number[];
  alpha?: number;
  spending?: AlphaSpendingFn;
  interim?: InterimLookInput;
}

export interface StageBoundary {
  look: number;
  fraction: number;
  cumulativeAlpha: number;
  incrementalAlpha: number;
  zCrit: number;
  twoSidedP: number;
}

export interface ConditionalPowerSummary {
  fraction: number;
  observedZ: number;
  assumedDrift: number;
  conditionalPower: number;
  verdict: "Strong futility" | "Borderline futility" | "Continue";
}

export interface GroupSequentialSuccess {
  ok: true;
  alpha: number;
  spending: AlphaSpendingFn;
  stages: StageBoundary[];
  conditionalPower: ConditionalPowerSummary | null;
  tableData: TableData;
}

export interface GroupSequentialError {
  ok: false;
  error: string;
}

export type GroupSequentialResult = GroupSequentialSuccess | GroupSequentialError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseFractions(
  text: string,
): { ok: true; fractions: number[] } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter at least 2 information fractions ending at 1.0." };
  }
  const tokens = trimmed.split(/[,\s;]+/);
  const fractions: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const val = parseStrictFinite(tokens[i]);
    if (val === null) {
      return { ok: false, error: `Fraction ${i + 1} is not a valid finite number.` };
    }
    fractions.push(val);
  }
  if (fractions.length < 2) {
    return { ok: false, error: "Group-sequential design requires at least 2 looks." };
  }
  return { ok: true, fractions };
}

function fmtP(p: number): string {
  if (p < 1e-4 && p > 0) return p.toExponential(2);
  return p.toFixed(4);
}

export function computeGroupSequential(input: GroupSequentialInput): GroupSequentialResult {
  const { fractions, alpha = 0.05, spending = "obf", interim } = input;

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Two-sided α must be strictly between 0 and 1." };
  }
  if (!Array.isArray(fractions) || fractions.length < 2) {
    return { ok: false, error: "Provide at least 2 information fractions." };
  }

  for (let i = 0; i < fractions.length; i++) {
    const f = fractions[i];
    if (!Number.isFinite(f) || f <= 0 || f > 1) {
      return { ok: false, error: "All information fractions must be in (0, 1]." };
    }
    if (i > 0 && f <= fractions[i - 1]) {
      return { ok: false, error: "Information fractions must be strictly increasing." };
    }
  }
  const kTotal = fractions.length;
  if (Math.abs(fractions[kTotal - 1] - 1) > 1e-9) {
    return { ok: false, error: "The final information fraction must equal 1.0." };
  }

  const pHp = 2 * (1 - normalCdf(3));
  if (spending === "haybittle-peto" && (kTotal - 1) * pHp >= alpha) {
    return {
      ok: false,
      error: `Haybittle-Peto interim alpha (${((kTotal - 1) * pHp).toFixed(4)}) exceeds total α (${alpha}).`,
    };
  }

  const zAlpha = normalQuantile(1 - alpha / 2);
  const stages: StageBoundary[] = [];

  // Lan-DeMets boundaries by recursive numerical integration over the
  // Brownian-motion scale B(t) = sqrt(t) * Z(t) (independent increments).
  // The incremental alpha is the *exit probability* at a look, not its
  // nominal p-value: solving quantile(1 - incAlpha/2) ignores the
  // correlation between looks and overstates every boundary after the first.
  // Symmetric boundaries => density is even; integrate on x >= 0 only.
  const gridMax = Math.max(6, zAlpha + 1);
  const gridN = 601;
  const h = gridMax / (gridN - 1);
  const gridX = Array.from({ length: gridN }, (_, i) => i * h);
  const trapW = gridX.map((_, i) => (i === 0 || i === gridN - 1 ? 0.5 : 1));
  // Truncated density of B at the previous look (continuation region only).
  let density: number[] | null = null;
  let prevT = 0;
  let prevCum = 0;

  for (let i = 0; i < kTotal; i++) {
    const t = fractions[i];
    const isFinal = i === kTotal - 1;
    let cumTarget: number;
    if (spending === "obf") {
      cumTarget = isFinal ? alpha : 2 * (1 - normalCdf(zAlpha / Math.sqrt(t)));
    } else if (spending === "pocock") {
      cumTarget = isFinal ? alpha : alpha * Math.log(1 + (Math.E - 1) * t);
    } else {
      // Haybittle-Peto: interim |Z| > 3 fixed; final look spends to alpha.
      cumTarget = isFinal ? alpha : Number.NaN;
    }

    // Density of B(t) before applying this look's boundary.
    let g: number[];
    if (density === null) {
      const sd = Math.sqrt(t);
      g = gridX.map((x) => Math.exp(-0.5 * (x / sd) * (x / sd)) / (sd * Math.sqrt(2 * Math.PI)));
    } else {
      const sd = Math.sqrt(t - prevT);
      const norm = 1 / (sd * Math.sqrt(2 * Math.PI));
      g = new Array<number>(gridN).fill(0);
      for (let j = 0; j < gridN; j++) {
        let acc = 0;
        for (let m = 0; m < gridN; m++) {
          if (density[m] === 0) continue;
          const u1 = (gridX[j] - gridX[m]) / sd;
          const u2 = (gridX[j] + gridX[m]) / sd;
          acc += trapW[m] * density[m] * (Math.exp(-0.5 * u1 * u1) + Math.exp(-0.5 * u2 * u2));
        }
        g[j] = acc * h * norm;
      }
    }

    let zCrit: number;
    let cumAlpha: number;
    if (spending === "haybittle-peto" && !isFinal) {
      zCrit = 3;
      const c = zCrit * Math.sqrt(t);
      let contMass = 0;
      for (let j = 0; j < gridN; j++) if (gridX[j] <= c) contMass += 2 * trapW[j] * g[j] * h;
      cumAlpha = Math.min(1, Math.max(prevCum, 1 - contMass));
    } else {
      // Find c = zCrit*sqrt(t) with continuation mass exactly 1 - cumTarget.
      const targetCont = (1 - cumTarget) / 2; // half-line mass
      let acc = 0;
      let c = gridMax;
      for (let j = 0; j < gridN; j++) {
        const cell = trapW[j] * g[j] * h;
        if (acc + cell >= targetCont) {
          const frac = cell > 0 ? (targetCont - acc) / cell : 0;
          c = gridX[j] - h / 2 + frac * h;
          break;
        }
        acc += cell;
      }
      c = Math.max(0, c);
      zCrit = c / Math.sqrt(t);
      cumAlpha = cumTarget;
    }

    const incAlpha = Math.max(0, cumAlpha - prevCum);
    stages.push({
      look: i + 1,
      fraction: t,
      cumulativeAlpha: cumAlpha,
      incrementalAlpha: incAlpha,
      zCrit,
      twoSidedP: 2 * (1 - normalCdf(zCrit)),
    });

    const cBound = zCrit * Math.sqrt(t);
    density = g.map((v, j) => (gridX[j] <= cBound ? v : 0));
    prevT = t;
    prevCum = cumAlpha;
  }

  let conditionalPower: ConditionalPowerSummary | null = null;
  if (interim !== undefined) {
    if (!Number.isFinite(interim.fraction) || interim.fraction <= 0 || interim.fraction >= 1) {
      return { ok: false, error: "Interim information fraction must be strictly between 0 and 1." };
    }
    if (!Number.isFinite(interim.observedZ)) {
      return { ok: false, error: "Observed interim Z must be a finite number." };
    }
    if (interim.driftTheta !== undefined && !Number.isFinite(interim.driftTheta)) {
      return { ok: false, error: "Assumed drift θ must be a finite number." };
    }

    const t = interim.fraction;
    const assumedDrift =
      interim.driftTheta !== undefined ? interim.driftTheta : interim.observedZ / Math.sqrt(t);
    const zFinal = stages[kTotal - 1].zCrit;
    // Two-sided: rejection in either tail at the final look.
    const mu = interim.observedZ * Math.sqrt(t) + assumedDrift * (1 - t);
    const sdFinal = Math.sqrt(1 - t);
    const cp = Math.min(
      1,
      Math.max(0, 1 - normalCdf((zFinal - mu) / sdFinal) + normalCdf((-zFinal - mu) / sdFinal)),
    );
    const verdict =
      cp < 0.1 ? "Strong futility" : cp < 0.2 ? "Borderline futility" : "Continue";

    conditionalPower = {
      fraction: t,
      observedZ: interim.observedZ,
      assumedDrift,
      conditionalPower: cp,
      verdict,
    };
  }

  const rows: (string | null)[][] = stages.map((s) => [
    `Look ${s.look}`,
    s.fraction.toFixed(2),
    fmtP(s.cumulativeAlpha),
    fmtP(s.incrementalAlpha),
    s.zCrit.toFixed(3),
    fmtP(s.twoSidedP),
  ]);

  if (conditionalPower) {
    rows.push([
      "Conditional Power",
      conditionalPower.fraction.toFixed(2),
      `Z = ${conditionalPower.observedZ.toFixed(2)}`,
      `θ = ${conditionalPower.assumedDrift.toFixed(2)}`,
      `${(conditionalPower.conditionalPower * 100).toFixed(1)}%`,
      conditionalPower.verdict,
    ]);
  }

  const tableData: TableData = {
    columns: ["Look", "Info Fraction", "Cum α", "Stage α", "Z Boundary", "Nominal p"],
    rows,
  };

  return { ok: true, alpha, spending, stages, conditionalPower, tableData };
}
