// Incidence-based Coverage Estimator (ICE) (Lee & Chao 1994, Roadmap S2-390).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseIceText(raw: string): Result<{ incidences: number[] }> {
  const toks = raw.split(/[\s,;]+/).filter(Boolean);
  if (toks.length < 2) return { ok: false, error: "Enter at least 2 positive integer species incidence counts." };
  const incidences: number[] = [];
  for (const t of toks) {
    const v = Number(t);
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { ok: false, error: `Invalid integer incidence "${t}".` };
    incidences.push(v);
  }
  if (incidences.filter((c) => c > 0).length < 1) return { ok: false, error: "Require at least 1 positive incidence." };
  return { ok: true, incidences };
}

export function computeIceRichness(input: { incidences: number[]; nSamples?: number; infreqThreshold?: number; rInfreq?: number }): Result<{
  sIce: number; sObs: number; sFreq: number; sInfreq: number; cIce: number; gamma2: number; rInfreq: number; tableData: TableData;
}> {
  const arr = input?.incidences;
  const k = input?.infreqThreshold ?? 10;
  if (!Array.isArray(arr) || arr.length < 1 || arr.some((v) => !Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
    return { ok: false, error: "Provide non-negative finite integer incidences." };
  }
  const pos = arr.filter((v) => v > 0);
  if (pos.length < 1) return { ok: false, error: "Require at least 1 positive incidence." };
  const maxQ = pos.reduce((m, v) => Math.max(m, v), -Infinity);
  const nSamples = input?.nSamples ?? Math.max(maxQ, 2);
  if (!Number.isFinite(nSamples) || !Number.isInteger(nSamples) || nSamples < 2 || maxQ > nSamples) {
    return { ok: false, error: "Require integer nSamples >= 2 and >= max(incidences)." };
  }
  if (!Number.isFinite(k) || !Number.isInteger(k) || k < 2) {
    return { ok: false, error: "Infrequent threshold k must be an integer >= 2." };
  }
  // Lee & Chao gamma^2 uses R_infreq (sampling units containing at
  // least one infrequent species), not total T. It cannot be derived
  // from species incidences alone, so accept it explicitly; when
  // omitted, R_infreq = T is assumed and disclosed in the table.
  const rInfreq = input?.rInfreq ?? nSamples;
  if (!Number.isFinite(rInfreq) || !Number.isInteger(rInfreq) || rInfreq < 2 || rInfreq > nSamples) {
    return { ok: false, error: "Require integer rInfreq in [2, nSamples] (units containing an infrequent species)." };
  }
  const sObs = pos.length;
  const freq = pos.filter((q) => q > k);
  const infreq = pos.filter((q) => q <= k);
  const sFreq = freq.length;
  const sInfreq = infreq.length;
  if (sInfreq === 0) {
    return finiteOk({
      ok: true, sIce: sFreq, sObs, sFreq, sInfreq: 0, cIce: 1, gamma2: 0, rInfreq,
      tableData: { columns: ["ICE Richness Metric", "Value", "Notes"], rows: [["S_ICE", String(sFreq), "No infrequent taxa"], ["C_ICE", "1.0000", `k=${k}, T=${nSamples}`], ["gamma^2", "0.0000", "S_infreq=0"]] },
    });
  }
  const nInfreq = infreq.reduce((s, q) => s + q, 0);
  const q1 = infreq.filter((q) => q === 1).length;
  const cIce = 1 - q1 / nInfreq;
  if (cIce <= 0) return { ok: false, error: "All infrequent taxa are uniques (C_ice = 0); ICE is undefined." };
  if (nInfreq <= 1) return { ok: false, error: "Require N_infreq > 1 for ICE CV estimation." };
  let sumQ = 0;
  for (const q of infreq) sumQ += q * (q - 1);
  const maxInfreqQ = infreq.reduce((m, v) => Math.max(m, v), -Infinity);
  if (rInfreq < maxInfreqQ) {
    return { ok: false, error: `rInfreq must be >= max infrequent incidence (${maxInfreqQ}).` };
  }
  const m = rInfreq / (rInfreq - 1);
  const gamma2 = Math.max(0, (sInfreq / cIce) * m * (sumQ / (nInfreq * (nInfreq - 1))) - 1);
  const sIce = sFreq + sInfreq / cIce + (q1 / cIce) * gamma2;
  return finiteOk({
    ok: true, sIce, sObs, sFreq, sInfreq, cIce, gamma2, rInfreq,
    tableData: {
      columns: ["ICE Richness Metric", "Value", "Notes"],
      rows: [
        ["S_ICE", sIce.toFixed(3), `k=${k}, T=${nSamples}, R_infreq=${rInfreq}${input?.rInfreq === undefined ? " (assumed = T; supply rInfreq for exact ICE)" : ""}, S_obs=${sObs}`],
        ["C_ICE (coverage)", cIce.toFixed(4), `Q1=${q1}, N_infreq=${nInfreq}`],
        ["gamma^2 (CV^2)", gamma2.toFixed(4), `S_freq=${sFreq}, S_infreq=${sInfreq}`],
      ],
    },
  });
}
