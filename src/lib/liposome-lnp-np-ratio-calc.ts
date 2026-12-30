// LNP/mRNA N/P charge ratio, lipid ethanol mix & microfluidic FRR (Roadmap D4-228).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface LnpNpResult {
  mrnaNmolNt: number;
  lipidNmolN: number;
  npRatio: number;
  tableData: TableData;
}

export function computeLnpNpRatio(input: {
  mrnaMassUg: number;
  ionizableLipidMassUg: number;
  ionizableLipidMw: number;
  aminesPerLipid?: number;
  avgNtMw?: number;
}): Result<LnpNpResult> {
  const mrnaMassUg = input?.mrnaMassUg;
  const ionizableLipidMassUg = input?.ionizableLipidMassUg;
  const ionizableLipidMw = input?.ionizableLipidMw;
  const aminesPerLipid = input?.aminesPerLipid ?? 1;
  const avgNtMw = input?.avgNtMw ?? 330;
  if ([mrnaMassUg, ionizableLipidMassUg, ionizableLipidMw, aminesPerLipid, avgNtMw].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "All masses, molecular weights, and amine counts must be > 0." };
  }
  const mrnaNmolNt = (mrnaMassUg * 1000) / avgNtMw;
  const lipidNmolN = ((ionizableLipidMassUg * 1000) / ionizableLipidMw) * aminesPerLipid;
  const npRatio = lipidNmolN / mrnaNmolNt;

  const tableData: TableData = {
    columns: ["LNP N/P Charge Ratio", "Value"],
    rows: [
      ["mRNA Phosphate (P)", `${mrnaNmolNt.toFixed(2)} nmol`],
      ["Ionizable Amine (N)", `${lipidNmolN.toFixed(2)} nmol`],
      ["N/P Molar Charge Ratio", `${npRatio.toFixed(2)} : 1`],
    ],
  };

  return finiteOk({ ok: true, mrnaNmolNt, lipidNmolN, npRatio, tableData });
}

export interface LipidEthanolResult {
  ionizableVolUl: number;
  helperVolUl: number;
  cholVolUl: number;
  pegVolUl: number;
  ethanolTopUpUl: number;
  tableData: TableData;
}

export function computeLipidEthanolMix(input: {
  totalLipidNmol: number;
  ionizablePct?: number;
  helperPct?: number;
  cholPct?: number;
  pegPct?: number;
  stockConcMm?: number;
  finalEthanolVolUl?: number;
}): Result<LipidEthanolResult> {
  const totalLipidNmol = input?.totalLipidNmol;
  const ionizablePct = input?.ionizablePct ?? 50;
  const helperPct = input?.helperPct ?? 10;
  const cholPct = input?.cholPct ?? 38.5;
  const pegPct = input?.pegPct ?? 1.5;
  const stockConcMm = input?.stockConcMm ?? 10;
  const finalEthanolVolUl = input?.finalEthanolVolUl ?? 250;
  if ([totalLipidNmol, stockConcMm, finalEthanolVolUl].some((v) => !Number.isFinite(v) || v <= 0) ||
      [ionizablePct, helperPct, cholPct, pegPct].some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: "Lipid amount, stock concentration, and final volume must be > 0." };
  }
  const sumPct = ionizablePct + helperPct + cholPct + pegPct;
  if (Math.abs(sumPct - 100) > 0.5) {
    return { ok: false, error: `Lipid mol% must sum to 100% (got ${sumPct.toFixed(1)}%).` };
  }
  // nmol / mM (= nmol/uL) -> uL
  const ionizableVolUl = (totalLipidNmol * (ionizablePct / 100)) / stockConcMm;
  const helperVolUl = (totalLipidNmol * (helperPct / 100)) / stockConcMm;
  const cholVolUl = (totalLipidNmol * (cholPct / 100)) / stockConcMm;
  const pegVolUl = (totalLipidNmol * (pegPct / 100)) / stockConcMm;
  const used = ionizableVolUl + helperVolUl + cholVolUl + pegVolUl;
  if (used > finalEthanolVolUl) {
    return { ok: false, error: `Stock volumes (${used.toFixed(1)} µL) exceed final ethanol volume (${finalEthanolVolUl} µL).` };
  }
  const ethanolTopUpUl = finalEthanolVolUl - used;

  const tableData: TableData = {
    columns: ["Ethanol Lipid Phase Mix", "Volume (µL)"],
    rows: [
      [`Ionizable Lipid (${ionizablePct}%)`, `${ionizableVolUl.toFixed(2)}`],
      [`Helper DSPC/DOPE (${helperPct}%)`, `${helperVolUl.toFixed(2)}`],
      [`Cholesterol (${cholPct}%)`, `${cholVolUl.toFixed(2)}`],
      [`PEG-Lipid (${pegPct}%)`, `${pegVolUl.toFixed(2)}`],
      ["Ethanol Top-Up", `${ethanolTopUpUl.toFixed(2)}`],
    ],
  };

  return finiteOk({ ok: true, ionizableVolUl, helperVolUl, cholVolUl, pegVolUl, ethanolTopUpUl, tableData });
}

export interface MicrofluidicFrrResult {
  aqueousVolUl: number;
  ethanolVolUl: number;
  aqueousFlowMlMin: number;
  ethanolFlowMlMin: number;
  runTimeMin: number;
  tableData: TableData;
}

export function computeMicrofluidicFrrMix(input: {
  totalVolUl: number;
  frrAqToEt?: number;
  totalFlowMlMin?: number;
}): Result<MicrofluidicFrrResult> {
  const totalVolUl = input?.totalVolUl;
  const frrAqToEt = input?.frrAqToEt ?? 3;
  const totalFlowMlMin = input?.totalFlowMlMin ?? 12;
  if ([totalVolUl, frrAqToEt, totalFlowMlMin].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Total volume, FRR, and total flow rate must be > 0." };
  }
  const ethanolVolUl = totalVolUl / (frrAqToEt + 1);
  const aqueousVolUl = totalVolUl - ethanolVolUl;
  const ethanolFlowMlMin = totalFlowMlMin / (frrAqToEt + 1);
  const aqueousFlowMlMin = totalFlowMlMin - ethanolFlowMlMin;
  const runTimeMin = totalVolUl / 1000 / totalFlowMlMin;

  const tableData: TableData = {
    columns: ["Microfluidic FRR Plan", "Value"],
    rows: [
      ["Aqueous / Ethanol Volumes", `${aqueousVolUl.toFixed(1)} / ${ethanolVolUl.toFixed(1)} µL (FRR ${frrAqToEt}:1)`],
      ["Aqueous / Ethanol Flow Rates", `${aqueousFlowMlMin.toFixed(2)} / ${ethanolFlowMlMin.toFixed(2)} mL/min`],
      ["Estimated Run Time", `${(runTimeMin * 60).toFixed(1)} s`],
    ],
  };

  return finiteOk({ ok: true, aqueousVolUl, ethanolVolUl, aqueousFlowMlMin, ethanolFlowMlMin, runTimeMin, tableData });
}
