// Cryostat sectioning, slide antibody volume, and wash-buffer batch planning (Roadmap D4-220).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BlockSectionResult {
  totalSections: number;
  slidesNeeded: number;
  depthCoveredUm: number;
  tableData: TableData;
}

export function computeBlockSectionCount(input: {
  blockDepthUm: number;
  thicknessUm?: number;
  sectionsPerSlide?: number;
}): Result<BlockSectionResult> {
  const blockDepthUm = input?.blockDepthUm;
  const thicknessUm = input?.thicknessUm ?? 10;
  const sectionsPerSlide = input?.sectionsPerSlide ?? 3;
  if (!Number.isFinite(blockDepthUm) || !Number.isFinite(thicknessUm) || !Number.isInteger(sectionsPerSlide) ||
      blockDepthUm <= 0 || thicknessUm <= 0 || sectionsPerSlide < 1) {
    return { ok: false, error: "Require block depth & thickness > 0 µm and integer sections/slide >= 1." };
  }
  const totalSections = Math.floor(blockDepthUm / thicknessUm);
  if (totalSections < 1) {
    return { ok: false, error: "Block depth must be at least one section thickness." };
  }
  const slidesNeeded = Math.ceil(totalSections / sectionsPerSlide);
  const depthCoveredUm = totalSections * thicknessUm;
  if (![totalSections, slidesNeeded, depthCoveredUm].every(Number.isFinite)) {
    return { ok: false, error: "Section count overflowed (depth/thickness too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["Cryostat Sectioning", "Value"],
    rows: [
      ["Total Sections Cut", `${totalSections} (${thicknessUm} µm thick)`],
      ["Slides Required", `${slidesNeeded} (${sectionsPerSlide} sections/slide)`],
      ["Total Depth Covered", `${depthCoveredUm.toFixed(1)} µm`],
    ],
  };

  return finiteOk({ ok: true, totalSections, slidesNeeded, depthCoveredUm, tableData });
}

export interface SlideAbResult {
  totalWorkingVolUl: number;
  antibodyStockUl: number;
  diluentBufferUl: number;
  tableData: TableData;
}

export function computeSlideAntibodyVolume(input: {
  slides: number;
  volPerSlideUl?: number;
  dilutionDenom: number;
  overagePct?: number;
}): Result<SlideAbResult> {
  const slides = input?.slides;
  const volPerSlideUl = input?.volPerSlideUl ?? 150;
  const dilutionDenom = input?.dilutionDenom;
  const overagePct = input?.overagePct ?? 15;
  if (!Number.isInteger(slides) || slides < 1 || !Number.isFinite(volPerSlideUl) || volPerSlideUl <= 0 ||
      !Number.isFinite(dilutionDenom) || dilutionDenom <= 1 || !Number.isFinite(overagePct) || overagePct < 0 || overagePct > 100) {
    return { ok: false, error: "Require slides >= 1, volume > 0 µL, dilution 1:N with N > 1, overage 0–100%." };
  }
  const totalWorkingVolUl = slides * volPerSlideUl * (1 + overagePct / 100);
  const antibodyStockUl = totalWorkingVolUl / dilutionDenom;
  const diluentBufferUl = totalWorkingVolUl - antibodyStockUl;
  if (![totalWorkingVolUl, antibodyStockUl, diluentBufferUl].every(Number.isFinite)) {
    return { ok: false, error: "Antibody volumes overflowed (inputs too large to represent)." };
  }

  const tableData: TableData = {
    columns: ["IF/IHC Slide Antibody Prep", "Value"],
    rows: [
      ["Working Solution Total", `${totalWorkingVolUl.toFixed(1)} µL (${overagePct}% overage)`],
      [`Primary Ab Stock (1:${dilutionDenom})`, `${antibodyStockUl.toFixed(2)} µL`],
      ["Blocking / Diluent Buffer", `${diluentBufferUl.toFixed(2)} µL`],
    ],
  };

  return finiteOk({ ok: true, totalWorkingVolUl, antibodyStockUl, diluentBufferUl, tableData });
}

export interface WashBatchResult {
  totalWashMl: number;
  jarsNeeded: number;
  tableData: TableData;
}

export function computeBufferWashBatch(input: {
  jarVolMl?: number;
  washesPerStep: number;
  steps?: number;
  jarCapacitySlides?: number;
  slides?: number;
}): Result<WashBatchResult> {
  const jarVolMl = input?.jarVolMl ?? 50;
  const washesPerStep = input?.washesPerStep;
  const steps = input?.steps ?? 2;
  const jarCapacitySlides = input?.jarCapacitySlides ?? 10;
  const slides = input?.slides ?? 10;
  if (!Number.isFinite(jarVolMl) || jarVolMl <= 0 || !Number.isInteger(washesPerStep) || washesPerStep < 1 ||
      !Number.isInteger(steps) || steps < 1 || !Number.isInteger(jarCapacitySlides) || jarCapacitySlides < 1 ||
      !Number.isInteger(slides) || slides < 1) {
    return { ok: false, error: "Require positive jar volume and positive integer wash/slide counts." };
  }
  const jarsNeeded = Math.ceil(slides / jarCapacitySlides);
  const totalWashMl = jarVolMl * washesPerStep * steps * jarsNeeded;
  if (!Number.isFinite(totalWashMl)) {
    return { ok: false, error: "Wash volume overflowed (inputs too large to represent)." };
  }

  const tableData: TableData = {
    columns: ["Wash Buffer Batch Prep", "Value"],
    rows: [
      ["Coplin Jars Needed", `${jarsNeeded} (${slides} slides)`],
      ["Total Buffer Volume", `${totalWashMl.toFixed(0)} mL (${(totalWashMl / 1000).toFixed(2)} L)`],
    ],
  };

  return finiteOk({ ok: true, totalWashMl, jarsNeeded, tableData });
}
