// RIP-seq RNA immunoprecipitation calculator (Roadmap D4-280).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface RipFoldResult {
  foldEnrichment: number;
  log2Enrichment: number;
  tableData: TableData;
}

export function computeRipFoldEnrichment(input: {
  ipSignal: number;
  iggSignal: number;
}): Result<RipFoldResult> {
  const { ipSignal, iggSignal } = input ?? {};
  if (![ipSignal, iggSignal].every(Number.isFinite) || ipSignal <= 0 || iggSignal <= 0) {
    return { ok: false, error: "IP and IgG signals must be finite and > 0." };
  }
  const foldEnrichment = ipSignal / iggSignal;
  const log2Enrichment = Math.log2(foldEnrichment);
  const tableData: TableData = {
    columns: ["RIP-seq Fold Enrichment", "Value"],
    rows: [
      ["Fold Enrichment (IP / IgG)", `${foldEnrichment.toFixed(2)}x`],
      ["log2(Fold Enrichment)", log2Enrichment.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, foldEnrichment, log2Enrichment, tableData });
}

export interface RipPctInputResult {
  pctInput: number;
  adjustedInputCt: number;
  tableData: TableData;
}

export function computeRipPctInput(input: {
  ctInput: number;
  ctIp: number;
  dilutionFactor: number;
}): Result<RipPctInputResult> {
  const { ctInput, ctIp, dilutionFactor } = input ?? {};
  if (![ctInput, ctIp, dilutionFactor].every(Number.isFinite) || dilutionFactor <= 0) {
    return { ok: false, error: "Ct values must be finite and dilutionFactor > 0." };
  }
  const adjustedInputCt = ctInput - Math.log2(dilutionFactor);
  const pctInput = 100 * Math.pow(2, adjustedInputCt - ctIp);
  const tableData: TableData = {
    columns: ["RIP-qPCR % Input", "Value"],
    rows: [
      ["Adjusted Input Ct", adjustedInputCt.toFixed(2)],
      ["% Input Recovery", `${pctInput.toFixed(2)}%`],
    ],
  };
  return finiteOk({ ok: true, pctInput, adjustedInputCt, tableData });
}

export interface RipBeadResult {
  beadSlurryUl: number;
  tableData: TableData;
}

export function computeRipBeadAntibody(input: {
  antibodyUg: number;
  ugPer10UlBeads?: number;
}): Result<RipBeadResult> {
  const antibodyUg = input?.antibodyUg;
  const capacity = input?.ugPer10UlBeads ?? 2.5;
  if (![antibodyUg, capacity].every(Number.isFinite) || antibodyUg <= 0 || capacity <= 0) {
    return { ok: false, error: "Antibody mass and bead capacity must be finite and > 0." };
  }
  const beadSlurryUl = (antibodyUg / capacity) * 10;
  const tableData: TableData = {
    columns: ["RIP Bead Slurry Prep", "Value"],
    rows: [
      ["Antibody Mass", `${antibodyUg.toFixed(1)} µg`],
      ["Protein A/G Slurry", `${beadSlurryUl.toFixed(1)} µL`],
    ],
  };
  return finiteOk({ ok: true, beadSlurryUl, tableData });
}
