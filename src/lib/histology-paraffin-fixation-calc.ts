// Histology formalin fixation, ethanol dehydration & paraffin trim yield (Roadmap D4-242).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface FormalinFixResult {
  minFixationHr: number;
  recommendedFixativeMl: number;
  tableData: TableData;
}

export function computeFormalinFixationTime(input: {
  thicknessMm: number;
  tissueVolMl?: number;
  penetrationMmHr?: number;
}): Result<FormalinFixResult> {
  const thicknessMm = input?.thicknessMm;
  const tissueVolMl = input?.tissueVolMl ?? 2;
  const penetrationMmHr = input?.penetrationMmHr ?? 1;
  if (
    !Number.isFinite(thicknessMm) || thicknessMm <= 0 ||
    !Number.isFinite(tissueVolMl) || tissueVolMl <= 0 ||
    !Number.isFinite(penetrationMmHr) || penetrationMmHr <= 0
  ) {
    return { ok: false, error: "Require thickness, tissue volume, and penetration rate > 0." };
  }
  // Bilateral diffusion from both surfaces
  const minFixationHr = thicknessMm / 2 / penetrationMmHr;
  const recommendedFixativeMl = tissueVolMl * 10;

  const tableData: TableData = {
    columns: ["10% NBF Formalin Fixation", "Value"],
    rows: [
      ["Minimum Penetration Time", `${String(Number(minFixationHr.toPrecision(4)))} hr`],
      ["Recommended 10:1 Fixative Volume", `${String(Number(recommendedFixativeMl.toPrecision(4)))} mL`],
    ],
  };

  return finiteOk({ ok: true, minFixationHr, recommendedFixativeMl, tableData });
}

export interface EthanolDilResult {
  ethanol100Ml: number;
  waterMl: number;
  tableData: TableData;
}

export function computeEthanolDehydrationSeries(input: {
  targetPct: number;
  totalVolMl: number;
}): Result<EthanolDilResult> {
  const { targetPct, totalVolMl } = input ?? {};
  if (!Number.isFinite(targetPct) || targetPct <= 0 || targetPct > 100 || !Number.isFinite(totalVolMl) || totalVolMl <= 0) {
    return { ok: false, error: "Require target ethanol in (0, 100]% and volume > 0 mL." };
  }
  const ethanol100Ml = (targetPct / 100) * totalVolMl;
  const waterMl = totalVolMl - ethanol100Ml;

  const tableData: TableData = {
    columns: [`${targetPct}% Ethanol Dilution (${totalVolMl} mL)`, "Volume (mL)"],
    rows: [
      ["100% Absolute Ethanol", String(Number(ethanol100Ml.toPrecision(4)))],
      ["Deionized Water", String(Number(waterMl.toPrecision(4)))],
    ],
  };

  return finiteOk({ ok: true, ethanol100Ml, waterMl, tableData });
}

export interface ParaffinYieldResult {
  totalSections: number;
  slidesNeeded: number;
  tableData: TableData;
}

export function computeParaffinBlockTrimYield(input: {
  tissueDepthMm: number;
  sectionThicknessUm?: number;
  sectionsPerSlide?: number;
}): Result<ParaffinYieldResult> {
  const tissueDepthMm = input?.tissueDepthMm;
  const sectionThicknessUm = input?.sectionThicknessUm ?? 5;
  const sectionsPerSlide = input?.sectionsPerSlide ?? 2;
  if (
    !Number.isFinite(tissueDepthMm) || tissueDepthMm <= 0 ||
    !Number.isFinite(sectionThicknessUm) || sectionThicknessUm <= 0 ||
    !Number.isFinite(sectionsPerSlide) || sectionsPerSlide < 1 || !Number.isInteger(sectionsPerSlide)
  ) {
    return { ok: false, error: "Require depth > 0 mm, thickness > 0 µm, integer sections/slide >= 1." };
  }
  const totalSections = Math.floor((tissueDepthMm * 1000) / sectionThicknessUm);
  if (totalSections < 1) {
    return { ok: false, error: "Tissue depth is thinner than one section; no sections can be cut." };
  }
  const slidesNeeded = Math.ceil(totalSections / sectionsPerSlide);

  const tableData: TableData = {
    columns: ["Paraffin Block Section Yield", "Value"],
    rows: [
      [`Total ${sectionThicknessUm} µm Sections`, String(totalSections)],
      [`Slides Needed (${sectionsPerSlide}/slide)`, String(slidesNeeded)],
    ],
  };

  return finiteOk({ ok: true, totalSections, slidesNeeded, tableData });
}
