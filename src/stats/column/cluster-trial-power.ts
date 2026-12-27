// Cluster-Randomized & Stepped-Wedge Trial Power Suite (Roadmap S2-94).
import { normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface CalcError {
  ok: false;
  error: string;
}

export interface CrtPowerSuccess {
  ok: true;
  deff: number;
  nIndividualPerArm: number;
  nClusteredPerArm: number;
  clustersPerArm: number;
  totalSubjects: number;
  tableData: TableData;
}

export function computeCrtContinuous(input: {
  effectSizeD: number;
  clusterSizeM: number;
  icc: number;
  cv?: number;
  alpha?: number;
  power?: number;
}): CrtPowerSuccess | CalcError {
  const { effectSizeD, clusterSizeM, icc, cv = 0, alpha = 0.05, power = 0.8 } = input;
  if (!Number.isFinite(effectSizeD) || effectSizeD <= 0) {
    return { ok: false, error: "Standardized effect size (Cohen's d) must be positive." };
  }
  if (!Number.isFinite(clusterSizeM) || clusterSizeM < 1) {
    return { ok: false, error: "Mean cluster size (m) must be >= 1." };
  }
  if (!Number.isFinite(icc) || icc < 0 || icc >= 1) {
    return { ok: false, error: "ICC (ρ) must be in [0, 1)." };
  }
  if (!Number.isFinite(cv) || cv < 0) {
    return { ok: false, error: "Cluster size CV must be non-negative." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1 || !Number.isFinite(power) || power <= 0 || power >= 1) {
    return { ok: false, error: "Alpha and power must be strictly between 0 and 1." };
  }

  const zA = normalQuantile(1 - alpha / 2);
  const zB = normalQuantile(power);
  const deff = 1 + ((1 + cv * cv) * clusterSizeM - 1) * icc;
  const nIndividualPerArm = 2 * ((zA + zB) / effectSizeD) ** 2;
  const nClusteredPerArm = nIndividualPerArm * deff;
  const clustersPerArm = Math.ceil(nClusteredPerArm / clusterSizeM);
  const totalSubjects = Math.ceil(2 * clustersPerArm * clusterSizeM);

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Design Effect (DEFF)", deff.toFixed(3), `m = ${clusterSizeM}, ICC = ${icc}, CV = ${cv}`],
      ["Individual N / Arm", Math.ceil(nIndividualPerArm).toString(), `Cohen's d = ${effectSizeD}`],
      ["Clustered N / Arm", Math.ceil(nClusteredPerArm).toString(), "DEFF-adjusted"],
      ["Clusters / Arm", String(clustersPerArm), `${clustersPerArm * 2} total clusters`],
      ["Total Subjects", String(totalSubjects), `α = ${alpha}, power = ${(power * 100).toFixed(0)}%`],
    ],
  };

  return { ok: true, deff, nIndividualPerArm, nClusteredPerArm, clustersPerArm, totalSubjects, tableData };
}

export function computeCrtBinary(input: {
  p1: number;
  p2: number;
  clusterSizeM: number;
  icc: number;
  cv?: number;
  alpha?: number;
  power?: number;
}): CrtPowerSuccess | CalcError {
  const { p1, p2, clusterSizeM, icc, cv = 0, alpha = 0.05, power = 0.8 } = input;
  if (
    !Number.isFinite(p1) || p1 <= 0 || p1 >= 1 ||
    !Number.isFinite(p2) || p2 <= 0 || p2 >= 1 ||
    Math.abs(p1 - p2) < 1e-12
  ) {
    return { ok: false, error: "Proportions p1 and p2 must be distinct values in (0, 1)." };
  }
  if (!Number.isFinite(clusterSizeM) || clusterSizeM < 1 || !Number.isFinite(icc) || icc < 0 || icc >= 1 || !Number.isFinite(cv) || cv < 0) {
    return { ok: false, error: "Cluster size m >= 1, ICC in [0, 1), and CV >= 0 are required." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1 || !Number.isFinite(power) || power <= 0 || power >= 1) {
    return { ok: false, error: "Alpha and power must be strictly between 0 and 1." };
  }

  const zA = normalQuantile(1 - alpha / 2);
  const zB = normalQuantile(power);
  const pBar = 0.5 * (p1 + p2);
  const nIndividualPerArm =
    ((zA * Math.sqrt(2 * pBar * (1 - pBar)) + zB * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) /
      (p1 - p2)) **
    2;
  const deff = 1 + ((1 + cv * cv) * clusterSizeM - 1) * icc;
  const nClusteredPerArm = nIndividualPerArm * deff;
  const clustersPerArm = Math.ceil(nClusteredPerArm / clusterSizeM);
  const totalSubjects = Math.ceil(2 * clustersPerArm * clusterSizeM);

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Design Effect (DEFF)", deff.toFixed(3), `m = ${clusterSizeM}, ICC = ${icc}, CV = ${cv}`],
      ["Individual N / Arm", Math.ceil(nIndividualPerArm).toString(), `p₁ = ${p1}, p₂ = ${p2}`],
      ["Clustered N / Arm", Math.ceil(nClusteredPerArm).toString(), "DEFF-adjusted"],
      ["Clusters / Arm", String(clustersPerArm), `${clustersPerArm * 2} total clusters`],
      ["Total Subjects", String(totalSubjects), `α = ${alpha}, power = ${(power * 100).toFixed(0)}%`],
    ],
  };

  return { ok: true, deff, nIndividualPerArm, nClusteredPerArm, clustersPerArm, totalSubjects, tableData };
}

export interface SteppedWedgeSuccess {
  ok: true;
  deffSw: number;
  factorRatio: number;
  tableData: TableData;
}

export function computeSteppedWedgeDeff(input: {
  stepsK: number;
  subjectsPerStepM: number;
  icc: number;
  baselineStepsB?: number;
  postStepsT?: number;
}): SteppedWedgeSuccess | CalcError {
  const { stepsK, subjectsPerStepM, icc, baselineStepsB = 1, postStepsT = 1 } = input;
  if (!Number.isInteger(stepsK) || stepsK < 2) {
    return { ok: false, error: "Number of steps (k) must be an integer >= 2." };
  }
  if (!Number.isFinite(subjectsPerStepM) || subjectsPerStepM < 1) {
    return { ok: false, error: "Subjects per cluster-step (m) must be >= 1." };
  }
  if (!Number.isFinite(icc) || icc < 0 || icc >= 1) {
    return { ok: false, error: "ICC (ρ) must be in [0, 1)." };
  }
  if (!Number.isFinite(baselineStepsB) || baselineStepsB < 0 || !Number.isFinite(postStepsT) || postStepsT <= 0) {
    return { ok: false, error: "Baseline steps b >= 0 and post steps t > 0 are required." };
  }

  const num = 1 + icc * (stepsK * postStepsT * subjectsPerStepM + baselineStepsB * subjectsPerStepM - 1);
  const den = 1 + icc * (0.5 * stepsK * postStepsT * subjectsPerStepM + baselineStepsB * subjectsPerStepM - 1);
  const factorRatio = num / den;
  const deffSw = factorRatio * ((3 * (1 - icc)) / (2 * postStepsT * (stepsK - 1 / stepsK)));

  const tableData: TableData = {
    columns: ["Metric", "Value", "Notes"],
    rows: [
      ["Woertman DEFF_SW", deffSw.toFixed(4), `k = ${stepsK} steps, m = ${subjectsPerStepM}`],
      ["Correlation Ratio Factor", factorRatio.toFixed(4), `b = ${baselineStepsB}, t = ${postStepsT}, ICC = ${icc}`],
    ],
  };

  return { ok: true, deffSw, factorRatio, tableData };
}
