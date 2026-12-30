// Yeast tetrad dissection map distance, spore viability & 2:2 segregation (Roadmap D4-250).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TetradMapResult {
  totalTetrads: number;
  mapDistanceCm: number;
  linkageNote: string;
  tableData: TableData;
}

export function computeTetradMapDistance(input: {
  pd: number; // parental ditype
  npd: number; // non-parental ditype
  t: number; // tetratype
}): Result<TetradMapResult> {
  const { pd, npd, t } = input ?? {};
  if ([pd, npd, t].some((v) => !Number.isFinite(v) || v < 0 || !Number.isInteger(v))) {
    return { ok: false, error: "PD, NPD, and T counts must be non-negative integers." };
  }
  const totalTetrads = pd + npd + t;
  if (totalTetrads <= 0) {
    return { ok: false, error: "Total tetrad count must be > 0." };
  }
  // Perkins (1949) formula: X (cM) = 50 * (T + 6 * NPD) / Total
  const mapDistanceCm = (50 * (t + 6 * npd)) / totalTetrads;
  // Sweep195: PD > 2*NPD alone called 2 PD / 0 NPD "Linked". Require the
  // PD-vs-NPD asymmetry to also clear a one-sided binomial z > 1.645, and
  // flag Perkins distances > 50 cM as not interpretable as a map distance.
  const asymZ = pd + npd > 0 ? (pd - npd) / Math.sqrt(pd + npd) : 0;
  const linkageNote =
    (pd > npd * 2 && asymZ > 1.645
      ? "Linked (PD >> NPD)"
      : "Unlinked / Distant / Inconclusive") +
    // Sweep196 (CodeRabbit): >50 cM warning applies even when linked.
    (mapDistanceCm > 50 ? " (Perkins > 50 cM not interpretable as map distance)" : "");

  const tableData: TableData = {
    columns: ["Yeast Tetrad Linkage (Perkins)", "Value"],
    rows: [
      ["Total Tetrads (PD / NPD / T)", `${totalTetrads} (${pd} / ${npd} / ${t})`],
      ["Map Distance", `${mapDistanceCm.toFixed(2)} cM`],
      ["Assessment", linkageNote],
    ],
  };

  return finiteOk({ ok: true, totalTetrads, mapDistanceCm, linkageNote, tableData });
}

export interface SporeViabilityResult {
  viabilityPct: number;
  totalSpores: number;
  tableData: TableData;
}

export function computeTetradSporeViability(input: {
  viableSpores: number;
  dissectedTetrads: number;
}): Result<SporeViabilityResult> {
  const { viableSpores, dissectedTetrads } = input ?? {};
  if (
    !Number.isFinite(viableSpores) || !Number.isFinite(dissectedTetrads) ||
    !Number.isInteger(viableSpores) || !Number.isInteger(dissectedTetrads) ||
    dissectedTetrads <= 0 || viableSpores < 0 || viableSpores > dissectedTetrads * 4
  ) {
    return { ok: false, error: "Require integer tetrads > 0 and 0 <= viable spores <= 4 × tetrads." };
  }
  const totalSpores = dissectedTetrads * 4;
  const viabilityPct = (viableSpores / totalSpores) * 100;

  const tableData: TableData = {
    columns: ["Spore Viability", "Value"],
    rows: [
      ["Viable / Total Spores", `${viableSpores} / ${totalSpores}`],
      ["Viability (%)", `${viabilityPct.toFixed(2)}%`],
    ],
  };

  return finiteOk({ ok: true, viabilityPct, totalSpores, tableData });
}

export interface Chi2SegResult {
  chi2: number;
  totalTetrads: number;
  nonMendelianPct: number;
  tableData: TableData;
}

export function computeTetradChi2Segregation(input: {
  pd: number;
  npd: number;
  t: number;
}): Result<Chi2SegResult> {
  const { pd, npd, t } = input ?? {};
  if ([pd, npd, t].some((v) => !Number.isFinite(v) || v < 0 || !Number.isInteger(v))) {
    return { ok: false, error: "PD, NPD, and T counts must be non-negative integers." };
  }
  const totalTetrads = pd + npd + t;
  if (totalTetrads <= 0) {
    return { ok: false, error: "Total tetrad count must be > 0." };
  }
  // Independent assortment expectation: 1 PD : 1 NPD : 4 T
  const ePd = totalTetrads / 6;
  const eNpd = totalTetrads / 6;
  const eT = (4 * totalTetrads) / 6;
  const chi2 =
    ((pd - ePd) * (pd - ePd)) / ePd +
    ((npd - eNpd) * (npd - eNpd)) / eNpd +
    ((t - eT) * (t - eT)) / eT;
  const nonMendelianPct = (Math.abs(pd - npd) / totalTetrads) * 100;

  const tableData: TableData = {
    columns: ["Independent Assortment χ² (1:1:4)", "Value"],
    rows: [
      ["χ² Statistic (df = 2)", chi2.toFixed(3)],
      ["PD vs NPD Asymmetry", `${nonMendelianPct.toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, chi2, totalTetrads, nonMendelianPct, tableData });
}
