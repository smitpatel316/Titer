// Immunoprecipitation (IP) Bead Slurry, Lysate Scale & Laemmli Elution (Roadmap D4-212).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface BeadSlurryResult {
  settledBeadUl: number;
  slurryVolUl: number;
  tableData: TableData;
}

export function computeBeadSlurryCapacity(input: {
  antibodyUg: number;
  capacityUgPerUlBeads?: number;
  slurryPct?: number;
}): Result<BeadSlurryResult> {
  const { antibodyUg } = input ?? {};
  const cap = input?.capacityUgPerUlBeads ?? 0.5;
  const slurryPct = input?.slurryPct ?? 50;
  if ([antibodyUg, cap, slurryPct].some((v) => !Number.isFinite(v) || v <= 0) || slurryPct > 100) {
    return { ok: false, error: "Require positive antibody mass/capacity and slurry % in (0, 100]." };
  }
  const settledBeadUl = antibodyUg / cap;
  const slurryVolUl = settledBeadUl / (slurryPct / 100);
  if (!Number.isFinite(settledBeadUl) || !Number.isFinite(slurryVolUl)) {
    return { ok: false, error: "Bead volumes overflowed to a non-finite value; rescale the inputs." };
  }
  const tableData: TableData = {
    columns: ["IP Bead Sizing", "Value"],
    rows: [
      ["Settled bead bed", `${settledBeadUl.toFixed(1)} µL`],
      [`${slurryPct}% slurry volume`, `${slurryVolUl.toFixed(1)} µL`],
    ],
  };
  return finiteOk({ ok: true, settledBeadUl, slurryVolUl, tableData });
}

export interface LysateScaleResult {
  lysateVolUl: number;
  lysisBufferTopUpUl: number;
  tableData: TableData;
}

export function computeLysateInputScale(input: {
  targetProteinUg: number;
  lysateConcUgUl: number;
  targetTotalVolUl?: number;
}): Result<LysateScaleResult> {
  const { targetProteinUg, lysateConcUgUl } = input ?? {};
  const totalVol = input?.targetTotalVolUl ?? 500;
  if ([targetProteinUg, lysateConcUgUl, totalVol].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All lysate input parameters must be positive." };
  }
  const lysateVolUl = targetProteinUg / lysateConcUgUl;
  if (!Number.isFinite(lysateVolUl)) return { ok: false, error: "Lysate volume overflowed to a non-finite value; rescale the inputs." };
  if (lysateVolUl > totalVol) return { ok: false, error: `Lysate volume (${lysateVolUl.toFixed(1)} µL) exceeds target total volume.` };
  const lysisBufferTopUpUl = totalVol - lysateVolUl;
  const tableData: TableData = {
    columns: ["IP Lysate Prep", "Volume (µL)"],
    rows: [
      ["Protein lysate", lysateVolUl.toFixed(1)],
      ["IP buffer top-up", lysisBufferTopUpUl.toFixed(1)],
    ],
  };
  return finiteOk({ ok: true, lysateVolUl, lysisBufferTopUpUl, tableData });
}

export interface ElutionLaemmliResult {
  stockVolUl: number;
  waterOrBufferUl: number;
  tableData: TableData;
}

export function computeElutionLaemmliPrep(input: {
  finalVolUl: number;
  stockX?: number;
  finalX?: number;
}): Result<ElutionLaemmliResult> {
  const { finalVolUl } = input ?? {};
  const stockX = input?.stockX ?? 4;
  const finalX = input?.finalX ?? 2;
  if ([finalVolUl, stockX, finalX].some((v) => !Number.isFinite(v) || v <= 0) || finalX >= stockX) {
    return { ok: false, error: "Require positive volume and 0 < finalX < stockX." };
  }
  const stockVolUl = (finalVolUl * finalX) / stockX;
  const waterOrBufferUl = finalVolUl - stockVolUl;
  const tableData: TableData = {
    columns: ["Laemmli Elution Buffer", "Volume (µL)"],
    rows: [
      [`${stockX}× Laemmli stock`, stockVolUl.toFixed(1)],
      ["PBS / lysis buffer", waterOrBufferUl.toFixed(1)],
    ],
  };
  return finiteOk({ ok: true, stockVolUl, waterOrBufferUl, tableData });
}
