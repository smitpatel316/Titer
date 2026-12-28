// Detergent CMC/Micelles, Liposome Lamellarity & Thin-Film Lipid Stock Calculator (Roadmap D4-110).
import type { TableData } from "../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
const BAD_LABEL = /^(nan|inf(inity)?)$/i;

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const DETERGENTS: Record<string, { cmcMm: number; aggNumber: number; mwDa: number }> = {
  DDM: { cmcMm: 0.17, aggNumber: 132, mwDa: 510.6 },
  LMNG: { cmcMm: 0.01, aggNumber: 90, mwDa: 1005.2 },
  CHAPS: { cmcMm: 8.0, aggNumber: 10, mwDa: 614.9 },
  OG: { cmcMm: 23.0, aggNumber: 78, mwDa: 292.4 },
  "Triton-X100": { cmcMm: 0.24, aggNumber: 140, mwDa: 647.0 },
  SDS: { cmcMm: 8.2, aggNumber: 62, mwDa: 288.4 },
  "Tween-20": { cmcMm: 0.06, aggNumber: 60, mwDa: 1227.5 },
};

export interface DetergentMicelleResult {
  preset: string;
  cmcMm: number;
  freeMonomerMm: number;
  micelleConcMm: number;
  foldCmc: number;
  pctWw: number;
  dialyzable: boolean;
  tableData: TableData;
}

export function computeDetergentMicelle(input: {
  preset?: string;
  totalConcMm: number;
  cmcMm?: number;
  aggNumber?: number;
  mwDa?: number;
}): Result<DetergentMicelleResult> {
  const { preset = "DDM", totalConcMm, cmcMm, aggNumber, mwDa } = input ?? {};
  if (!Number.isFinite(totalConcMm) || totalConcMm < 0) return { ok: false, error: "totalConcMm must be >= 0." };
  const p = Object.prototype.hasOwnProperty.call(DETERGENTS, preset) ? DETERGENTS[preset] : undefined;
  const cmc = cmcMm ?? p?.cmcMm;
  const agg = aggNumber ?? p?.aggNumber;
  const mw = mwDa ?? p?.mwDa;
  if (!p && (cmc === undefined || agg === undefined || mw === undefined)) {
    return { ok: false, error: `Unknown detergent "${preset}"; use ${Object.keys(DETERGENTS).join(", ")} or supply cmcMm/aggNumber/mwDa.` };
  }
  if (!Number.isFinite(cmc!) || cmc! <= 0 || !Number.isFinite(agg!) || agg! <= 0 || !Number.isFinite(mw!) || mw! <= 0) {
    return { ok: false, error: "cmcMm, aggNumber, and mwDa must be > 0." };
  }
  const freeMonomerMm = Math.min(totalConcMm, cmc!);
  const micelleConcMm = totalConcMm > cmc! ? (totalConcMm - cmc!) / agg! : 0;
  const foldCmc = totalConcMm / cmc!;
  const pctWw = (totalConcMm * 1e-3 * mw!) / 10; // g per 100 mL
  const dialyzable = cmc! >= 5;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Detergent / CMC (mM)", `${preset} / ${cmc}`],
      ["Free monomer (mM)", freeMonomerMm.toFixed(4)],
      ["Micelle conc (µM)", (micelleConcMm * 1000).toFixed(3)],
      ["Fold CMC", `${foldCmc.toFixed(2)}×`],
      ["Concentration (% w/v)", pctWw.toFixed(4)],
      ["Dialyzable (CMC ≥ 5 mM)", dialyzable ? "Yes" : "No"],
    ],
  };
  return { ok: true, preset, cmcMm: cmc!, freeMonomerMm, micelleConcMm, foldCmc, pctWw, dialyzable, tableData };
}

export interface LiposomeResult {
  lipidsPerVesicle: number;
  trappedVolLPerMol: number;
  vesicleConcNm: number;
  tableData: TableData;
}

export function computeLiposomeLamellarity(input: {
  diameterNm: number;
  bilayerThickNm?: number;
  headgroupAreaNm2?: number;
  lipidConcMm: number;
}): Result<LiposomeResult> {
  const { diameterNm, bilayerThickNm = 4, headgroupAreaNm2 = 0.7, lipidConcMm } = input ?? {};
  if (!Number.isFinite(diameterNm) || diameterNm <= 15) return { ok: false, error: "Vesicle diameter must be > 15 nm." };
  if (!Number.isFinite(bilayerThickNm) || bilayerThickNm <= 0 || bilayerThickNm * 2 >= diameterNm) {
    return { ok: false, error: "bilayerThickNm must be > 0 and less than diameterNm / 2." };
  }
  if (!Number.isFinite(headgroupAreaNm2) || headgroupAreaNm2 <= 0) return { ok: false, error: "headgroupAreaNm2 must be > 0." };
  if (!Number.isFinite(lipidConcMm) || lipidConcMm <= 0) return { ok: false, error: "lipidConcMm must be > 0." };
  const rOut = diameterNm / 2;
  const rIn = rOut - bilayerThickNm;
  const lipidsPerVesicle = (4 * Math.PI * (rOut * rOut + rIn * rIn)) / headgroupAreaNm2;
  const innerVolL = ((4 / 3) * Math.PI * Math.pow(rIn, 3)) * 1e-24;
  const trappedVolLPerMol = (innerVolL * 6.02214076e23) / lipidsPerVesicle;
  const vesicleConcNm = (lipidConcMm * 1e6) / lipidsPerVesicle;
  const tableData: TableData = {
    columns: ["Parameter", "Value"],
    rows: [
      ["Lipids / unilamellar vesicle", Math.round(lipidsPerVesicle).toLocaleString()],
      ["Trapped volume (L / mol lipid)", trappedVolLPerMol.toFixed(3)],
      ["Vesicle conc (nM)", vesicleConcNm.toFixed(3)],
    ],
  };
  return { ok: true, lipidsPerVesicle, trappedVolLPerMol, vesicleConcNm, tableData };
}

export interface LipidFilmComponent {
  name: string;
  molPct: number;
  mwDa: number;
  stockMgMl: number;
}

export function parseLipidFilmText(text: string): Result<{ components: LipidFilmComponent[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const components: LipidFilmComponent[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 4) return { ok: false, error: `Row ${i + 1}: expected 4 columns (name, molPct, mwDa, stockMgMl).` };
    const [name, mpStr, mwStr, stStr] = parts;
    // Sweep 185: header only when all numeric columns are labels;
    // "POPC, bad, 760, 25" is corrupt data, not a header.
    if (i === 0 && parseStrictFinite(mpStr) === null && parseStrictFinite(mwStr) === null && parseStrictFinite(stStr) === null && !BAD_LABEL.test(name)) continue;
    if (!name || BAD_LABEL.test(name)) return { ok: false, error: `Row ${i + 1}: lipid name cannot be empty, NaN, or Infinity.` };
    const molPct = parseStrictFinite(mpStr);
    const mwDa = parseStrictFinite(mwStr);
    const stockMgMl = parseStrictFinite(stStr);
    if (molPct === null || mwDa === null || stockMgMl === null || molPct <= 0 || mwDa <= 0 || stockMgMl <= 0) {
      return { ok: false, error: `Row ${i + 1}: molPct, mwDa, and stockMgMl must be finite and > 0.` };
    }
    components.push({ name, molPct, mwDa, stockMgMl });
  }
  if (components.length === 0) return { ok: false, error: "Need at least 1 lipid component." };
  return { ok: true, components };
}

export interface LipidFilmResult {
  totalUmol: number;
  totalMassMg: number;
  totalVolUl: number;
  items: { name: string; umol: number; massMg: number; volUl: number }[];
  tableData: TableData;
}

export function computeLipidStockFilm(input: { totalUmol: number; components: LipidFilmComponent[] }): Result<LipidFilmResult> {
  const { totalUmol, components } = input ?? {};
  if (!Number.isFinite(totalUmol) || totalUmol <= 0) return { ok: false, error: "totalUmol must be > 0." };
  if (!Array.isArray(components) || components.length === 0) return { ok: false, error: "Provide at least 1 lipid component." };
  let pctSum = 0;
  for (const c of components) {
    if (!c.name || BAD_LABEL.test(c.name.trim())) return { ok: false, error: "Invalid lipid name." };
    if (!Number.isFinite(c.molPct) || c.molPct <= 0 || !Number.isFinite(c.mwDa) || c.mwDa <= 0 || !Number.isFinite(c.stockMgMl) || c.stockMgMl <= 0) {
      return { ok: false, error: `Lipid ${c.name}: molPct, mwDa, and stockMgMl must be > 0.` };
    }
    pctSum += c.molPct;
  }
  if (Math.abs(pctSum - 100) > 0.5) {
    return { ok: false, error: `mol% values must sum to 100% (±0.5%); got ${pctSum.toFixed(2)}%.` };
  }
  let totalMassMg = 0;
  let totalVolUl = 0;
  const items = components.map((c) => {
    const umol = totalUmol * (c.molPct / 100);
    const massMg = (umol * c.mwDa) / 1000;
    const volUl = (massMg / c.stockMgMl) * 1000;
    totalMassMg += massMg;
    totalVolUl += volUl;
    return { name: c.name, umol, massMg, volUl };
  });
  const tableData: TableData = {
    columns: ["Lipid", "µmol", "Mass (mg)", "Stock Vol (µL)"],
    rows: items.map((x) => [x.name, x.umol.toFixed(3), x.massMg.toFixed(3), x.volUl.toFixed(1)]),
  };
  return { ok: true, totalUmol, totalMassMg, totalVolUl, items, tableData };
}
