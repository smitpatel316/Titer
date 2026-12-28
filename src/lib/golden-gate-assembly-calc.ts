// Golden Gate Multi-Part Assembly Stoichiometry, Master Mix & Cycling Plan (Roadmap D4-126).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface GgPartPlan {
  label: string;
  bp: number;
  concNgUl: number;
  massNg: number;
  volumeUl: number;
}

export interface GgMultipartResult {
  parts: GgPartPlan[];
  totalDnaVolUl: number;
  tableData: TableData;
}

export function computeGgMultipartStoichiometry(input: {
  backboneBp: number;
  backboneConcNgUl: number;
  targetFmol: number;
  insertRatio: number;
  insertBps: number[];
  insertConcsNgUl: number[];
}): Result<GgMultipartResult> {
  const { backboneBp, backboneConcNgUl, targetFmol, insertRatio, insertBps, insertConcsNgUl } = input ?? {};
  if ([backboneBp, backboneConcNgUl, targetFmol, insertRatio].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Backbone bp, concentration, target fmol, and insert ratio must be positive." };
  }
  if (!Array.isArray(insertBps) || insertBps.length < 1 || !Array.isArray(insertConcsNgUl) || insertConcsNgUl.length !== insertBps.length) {
    return { ok: false, error: "Provide equal-length non-empty arrays of insert sizes and concentrations." };
  }
  if (insertBps.some((v) => !Number.isFinite(v) || v <= 0) || insertConcsNgUl.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All insert sizes and concentrations must be positive finite numbers." };
  }
  const vecMass = (targetFmol * 660 * backboneBp) / 1e6;
  const parts: GgPartPlan[] = [{ label: "Backbone", bp: backboneBp, concNgUl: backboneConcNgUl, massNg: vecMass, volumeUl: vecMass / backboneConcNgUl }];
  for (let i = 0; i < insertBps.length; i++) {
    const mass = (targetFmol * insertRatio * 660 * insertBps[i]) / 1e6;
    parts.push({ label: `Insert ${i + 1}`, bp: insertBps[i], concNgUl: insertConcsNgUl[i], massNg: mass, volumeUl: mass / insertConcsNgUl[i] });
  }
  const totalDnaVolUl = parts.reduce((s, p) => s + p.volumeUl, 0);
  const tableData: TableData = {
    columns: ["Part", "Size (bp)", "Mass (ng)", "Volume (µL)"],
    rows: parts.map((p) => [p.label, String(p.bp), p.massNg.toFixed(2), p.volumeUl.toFixed(2)]),
  };
  return { ok: true, parts, totalDnaVolUl, tableData };
}

export interface GgMasterMixResult {
  enzymeName: string;
  bufferUl: number;
  typeIisEnzymeUl: number;
  t4LigaseUl: number;
  waterUl: number;
  scaleFactor: number;
  tableData: TableData;
}

export function computeGgReactionMasterMix(input: {
  enzymeName: "BsaI-HFv2" | "BsmBI-v2" | "BbsI";
  reactionVolUl: number;
  totalDnaVolUl: number;
  replicates?: number;
  overagePct?: number;
}): Result<GgMasterMixResult> {
  const { enzymeName, reactionVolUl, totalDnaVolUl } = input ?? {};
  if (enzymeName !== "BsaI-HFv2" && enzymeName !== "BsmBI-v2" && enzymeName !== "BbsI") {
    return { ok: false, error: 'enzymeName must be "BsaI-HFv2", "BsmBI-v2", or "BbsI".' };
  }
  const replicates = input?.replicates ?? 1;
  const overagePct = input?.overagePct ?? 10;
  if ([reactionVolUl, totalDnaVolUl, replicates, overagePct].some((v) => !Number.isFinite(v)) || reactionVolUl <= 0 || totalDnaVolUl < 0 || replicates < 1 || overagePct < 0) {
    return { ok: false, error: "Provide valid positive reaction volume, non-negative DNA volume, and replicates >= 1." };
  }
  const bufferUl = reactionVolUl / 10;
  // Standard Golden Gate: 1 µL Type IIS + 1 µL T4 ligase per 20 µL
  // reaction; scale with reaction volume instead of fixing 1 µL.
  const typeIisEnzymeUl = reactionVolUl / 20;
  const t4LigaseUl = reactionVolUl / 20;
  const waterUl = reactionVolUl - bufferUl - typeIisEnzymeUl - t4LigaseUl - totalDnaVolUl;
  if (waterUl < 0) return { ok: false, error: `DNA and enzyme volumes exceed ${reactionVolUl} µL reaction volume.` };
  const scaleFactor = Math.floor(replicates) * (1 + overagePct / 100);
  const tableData: TableData = {
    columns: ["Reagent", "Per Rxn (µL)", `Mix (×${scaleFactor.toFixed(2)})`],
    rows: [
      ["10× T4 DNA Ligase Buffer", bufferUl.toFixed(2), (bufferUl * scaleFactor).toFixed(2)],
      [enzymeName, typeIisEnzymeUl.toFixed(2), (typeIisEnzymeUl * scaleFactor).toFixed(2)],
      ["T4 DNA Ligase (400 U/µL)", t4LigaseUl.toFixed(2), (t4LigaseUl * scaleFactor).toFixed(2)],
      ["Nuclease-free H2O", waterUl.toFixed(2), (waterUl * scaleFactor).toFixed(2)],
    ],
  };
  return { ok: true, enzymeName, bufferUl, typeIisEnzymeUl, t4LigaseUl, waterUl, scaleFactor, tableData };
}

export interface GgCyclePlanResult {
  cycles: number;
  digestTempC: number;
  predictedFidelityPct: number;
  coloniesToScreen: number;
  tableData: TableData;
}

export function computeGgCycleEfficiencyPlan(input: {
  partCount: number;
  enzymeName: "BsaI-HFv2" | "BsmBI-v2" | "BbsI";
}): Result<GgCyclePlanResult> {
  const { partCount, enzymeName } = input ?? {};
  if (enzymeName !== "BsaI-HFv2" && enzymeName !== "BsmBI-v2" && enzymeName !== "BbsI") {
    return { ok: false, error: 'enzymeName must be "BsaI-HFv2", "BsmBI-v2", or "BbsI".' };
  }
  if (!Number.isFinite(partCount) || partCount < 2 || partCount > 30) {
    return { ok: false, error: "Part count must be in [2, 30]." };
  }
  const m = Math.floor(partCount);
  const cycles = m <= 4 ? 30 : m <= 10 ? 45 : 60;
  const digestTempC = enzymeName === "BsmBI-v2" ? 42 : 37;
  const predictedFidelityPct = Math.max(15, 98 * Math.pow(0.955, m - 2));
  const coloniesToScreen = Math.max(3, Math.ceil(3 / (predictedFidelityPct / 100)));
  const tableData: TableData = {
    columns: ["Protocol Parameter", "Value"],
    rows: [
      ["Fragment count", String(m)],
      ["Cycling protocol", `${cycles}× (${digestTempC}°C 5 min / 16°C 5 min)`],
      ["Est. assembly fidelity", `${predictedFidelityPct.toFixed(1)}%`],
      ["Recommended colonies to screen", String(coloniesToScreen)],
    ],
  };
  return { ok: true, cycles, digestTempC, predictedFidelityPct, coloniesToScreen, tableData };
}
