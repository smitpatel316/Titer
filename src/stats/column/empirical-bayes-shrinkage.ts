// Normal-Normal Empirical Bayes Shrinkage (DerSimonian-Laird tau2) (Roadmap S2-126).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type EbInputUnit = { label: string; estimate: number; se: number };

export function parseEbUnits(
  text: string,
): { ok: true; units: EbInputUnit[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const units: EbInputUnit[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 3) {
      return { ok: false, error: `Line ${i + 1} must be: Label, Estimate, SE.` };
    }
    const estimate = parseStrictFinite(parts[1]);
    const se = parseStrictFinite(parts[2]);
    if (estimate === null || se === null) {
      if (i === 0 && /[a-zA-Z]/.test(parts[1])) continue;
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    units.push({ label: parts[0] || `Unit ${i + 1}`, estimate, se });
  }
  if (units.length === 0) {
    return { ok: false, error: "Enter at least 3 units (Label, Estimate, SE)." };
  }
  return { ok: true, units };
}

export type EbPosteriorUnit = {
  label: string;
  estimate: number;
  se: number;
  shrinkageB: number;
  posteriorMean: number;
  posteriorSd: number;
  ciLow: number;
  ciHigh: number;
};

export type EmpiricalBayesResult =
  | {
      ok: true;
      k: number;
      cochranQ: number;
      tau2: number;
      muPrior: number;
      meanShrinkage: number;
      units: EbPosteriorUnit[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeEmpiricalBayes(rawUnits: EbInputUnit[]): EmpiricalBayesResult {
  const k = rawUnits.length;
  if (k < 3) {
    return { ok: false, error: "At least 3 units are required for Empirical Bayes shrinkage." };
  }
  for (const u of rawUnits) {
    if (!Number.isFinite(u.estimate) || !Number.isFinite(u.se) || u.se <= 0) {
      return { ok: false, error: `Unit "${u.label}" must have finite estimate and SE > 0.` };
    }
  }

  const ws = rawUnits.map((u) => 1 / (u.se * u.se));
  const sumW = ws.reduce((s, v) => s + v, 0);
  const sumW2 = ws.reduce((s, v) => s + v * v, 0);
  const muFE = rawUnits.reduce((s, u, i) => s + ws[i] * u.estimate, 0) / sumW;
  const cochranQ = rawUnits.reduce(
    (s, u, i) => s + ws[i] * (u.estimate - muFE) * (u.estimate - muFE),
    0,
  );
  const denom = sumW - sumW2 / sumW;
  const tau2 = denom > 0 ? Math.max(0, (cochranQ - (k - 1)) / denom) : 0;

  const wStars = rawUnits.map((u) => 1 / (u.se * u.se + tau2));
  const sumWStar = wStars.reduce((s, v) => s + v, 0);
  const muPrior = rawUnits.reduce((s, u, i) => s + wStars[i] * u.estimate, 0) / sumWStar;

  const units: EbPosteriorUnit[] = rawUnits.map((u) => {
    const se2 = u.se * u.se;
    const shrinkageB = se2 / (se2 + tau2);
    const posteriorMean = (1 - shrinkageB) * u.estimate + shrinkageB * muPrior;
    const posteriorSd = Math.sqrt(se2 * (1 - shrinkageB));
    return {
      label: u.label,
      estimate: u.estimate,
      se: u.se,
      shrinkageB,
      posteriorMean,
      posteriorSd,
      ciLow: posteriorMean - 1.95996398454 * posteriorSd,
      ciHigh: posteriorMean + 1.95996398454 * posteriorSd,
    };
  });

  const meanShrinkage = units.reduce((s, u) => s + u.shrinkageB, 0) / k;

  return {
    ok: true,
    k,
    cochranQ,
    tau2,
    muPrior,
    meanShrinkage,
    units,
    tableData: {
      columns: ["Unit", "Observed", "SE", "EB Mean", "EB SD", "Shrinkage B"],
      rows: units.map((u) => [
        u.label,
        u.estimate.toFixed(3),
        u.se.toFixed(3),
        u.posteriorMean.toFixed(3),
        u.posteriorSd.toFixed(3),
        u.shrinkageB.toFixed(3),
      ]),
    },
  };
}
