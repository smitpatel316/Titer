// Hepatic Clearance Well-Stirred, Parallel-Tube & First-Pass Models (Roadmap D4-213).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface HepaticClResult {
  clHepatic: number;
  extractionRatio: number;
  tableData: TableData;
}

export function computeWellStirredClh(input: {
  qhMlMinKg: number;
  fuBlood: number;
  clIntMlMinKg: number;
}): Result<HepaticClResult> {
  const { qhMlMinKg, fuBlood, clIntMlMinKg } = input ?? {};
  if ([qhMlMinKg, fuBlood, clIntMlMinKg].some((v) => !Number.isFinite(v) || v <= 0) || fuBlood > 1) {
    return { ok: false, error: "Require Q_H, CL_int > 0 and f_u in (0, 1]." };
  }
  const fuCl = fuBlood * clIntMlMinKg;
  const clHepatic = (qhMlMinKg * fuCl) / (qhMlMinKg + fuCl);
  const extractionRatio = clHepatic / qhMlMinKg;
  if (!Number.isFinite(clHepatic) || !Number.isFinite(extractionRatio)) {
    return { ok: false, error: "Well-stirred CL_H overflowed to a non-finite value; rescale the inputs." };
  }
  const tableData: TableData = {
    columns: ["Well-Stirred Hepatic Model", "Value"],
    rows: [
      ["CL_H (mL/min/kg)", clHepatic.toFixed(2)],
      ["Extraction ratio E_H", extractionRatio.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, clHepatic, extractionRatio, tableData });
}

export function computeParallelTubeClh(input: {
  qhMlMinKg: number;
  fuBlood: number;
  clIntMlMinKg: number;
}): Result<HepaticClResult> {
  const { qhMlMinKg, fuBlood, clIntMlMinKg } = input ?? {};
  if ([qhMlMinKg, fuBlood, clIntMlMinKg].some((v) => !Number.isFinite(v) || v <= 0) || fuBlood > 1) {
    return { ok: false, error: "Require Q_H, CL_int > 0 and f_u in (0, 1]." };
  }
  const extractionRatio = 1 - Math.exp(-(fuBlood * clIntMlMinKg) / qhMlMinKg);
  const clHepatic = qhMlMinKg * extractionRatio;
  const tableData: TableData = {
    columns: ["Parallel-Tube Hepatic Model", "Value"],
    rows: [
      ["CL_H (mL/min/kg)", clHepatic.toFixed(2)],
      ["Extraction ratio E_H", extractionRatio.toFixed(3)],
    ],
  };
  return finiteOk({ ok: true, clHepatic, extractionRatio, tableData });
}

export interface FirstPassResult {
  fh: number;
  fMaxPct: number;
  tableData: TableData;
}

export function computeFirstPassFhFg(input: {
  eh: number;
  fa?: number;
  fg?: number;
}): Result<FirstPassResult> {
  const eh = input?.eh;
  const fa = input?.fa ?? 1;
  const fg = input?.fg ?? 1;
  if ([eh, fa, fg].some((v) => !Number.isFinite(v) || v < 0 || v > 1)) {
    return { ok: false, error: "Require E_H, f_a, and F_G all in [0, 1]." };
  }
  const fh = 1 - eh;
  const fMaxPct = fa * fg * fh * 100;
  const tableData: TableData = {
    columns: ["Oral Bioavailability Ceiling", "Value"],
    rows: [
      ["Hepatic escape F_H (1 − E_H)", fh.toFixed(3)],
      ["Predicted F = f_a · F_G · F_H", `${fMaxPct.toFixed(1)}%`],
    ],
  };
  return finiteOk({ ok: true, fh, fMaxPct, tableData });
}
