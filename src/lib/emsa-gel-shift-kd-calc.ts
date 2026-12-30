// EMSA gel-shift fraction bound, Hill apparent Kd & poly(dI-dC) mix (Roadmap D4-244).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface EmsaBoundResult {
  fractionBound: number;
  pctBound: number;
  tableData: TableData;
}

export function computeEmsaBoundFraction(input: {
  shiftedIntensity: number;
  freeIntensity: number;
}): Result<EmsaBoundResult> {
  const { shiftedIntensity, freeIntensity } = input ?? {};
  if (!Number.isFinite(shiftedIntensity) || !Number.isFinite(freeIntensity) || shiftedIntensity < 0 || freeIntensity < 0) {
    return { ok: false, error: "Shifted and free band intensities must be finite and >= 0." };
  }
  if (shiftedIntensity + freeIntensity <= 0) {
    return { ok: false, error: "Total lane signal (shifted + free) must be > 0." };
  }
  // Scale by the larger signal first: shifted+free overflows to
  // Infinity at ~1e308 intensities and reported 0% bound for equal bands.
  const scaleI = Math.max(shiftedIntensity, freeIntensity);
  const fractionBound = (shiftedIntensity / scaleI) /
    (shiftedIntensity / scaleI + freeIntensity / scaleI);
  const pctBound = fractionBound * 100;

  const tableData: TableData = {
    columns: ["EMSA Fraction Bound", "Value"],
    rows: [
      ["Fraction Bound (θ)", fractionBound.toFixed(4)],
      ["Percent Shifted", `${pctBound.toFixed(2)}%`],
    ],
  };

  return finiteOk({ ok: true, fractionBound, pctBound, tableData });
}

export interface EmsaKdResult {
  apparentKdNm: number;
  tableData: TableData;
}

export function computeEmsaApparentKdHill(input: {
  proteinNm: number;
  fractionBound: number;
  hillN?: number;
}): Result<EmsaKdResult> {
  const proteinNm = input?.proteinNm;
  const fractionBound = input?.fractionBound;
  const hillN = input?.hillN ?? 1;
  if (
    !Number.isFinite(proteinNm) || proteinNm <= 0 ||
    !Number.isFinite(fractionBound) || fractionBound <= 0 || fractionBound >= 1 ||
    !Number.isFinite(hillN) || hillN <= 0 || hillN > 10
  ) {
    return { ok: false, error: "Require [P] > 0 nM, 0 < fraction bound < 1, Hill n in (0, 10]." };
  }
  const apparentKdNm = proteinNm * Math.pow((1 - fractionBound) / fractionBound, 1 / hillN);

  const tableData: TableData = {
    columns: ["EMSA Apparent Kd (Hill)", "Value"],
    rows: [
      ["Hill Coefficient (nH)", hillN.toFixed(2)],
      ["Apparent Kd", `${String(Number(apparentKdNm.toPrecision(4)))} nM`],
    ],
  };

  return finiteOk({ ok: true, apparentKdNm, tableData });
}

export interface EmsaPolyResult {
  polyDidcUl: number;
  bindingBufferUl: number;
  tableData: TableData;
}

export function computeEmsaPolyDidcMix(input: {
  nLanes: number;
  polyPerLaneUg?: number;
  stockMgMl?: number;
  rxnVolUl?: number;
}): Result<EmsaPolyResult> {
  const nLanes = input?.nLanes;
  const polyPerLaneUg = input?.polyPerLaneUg ?? 1;
  const stockMgMl = input?.stockMgMl ?? 1; // 1 ug/uL
  const rxnVolUl = input?.rxnVolUl ?? 20;
  if (
    !Number.isFinite(nLanes) || nLanes < 1 || !Number.isInteger(nLanes) ||
    !Number.isFinite(polyPerLaneUg) || polyPerLaneUg < 0 ||
    !Number.isFinite(stockMgMl) || stockMgMl <= 0 ||
    !Number.isFinite(rxnVolUl) || rxnVolUl <= 0
  ) {
    return { ok: false, error: "Require integer lanes >= 1, stock > 0 mg/mL, reaction vol > 0 µL." };
  }
  // The competitor + 10x buffer must physically fit in one reaction.
  if (polyPerLaneUg / stockMgMl + rxnVolUl / 10 > rxnVolUl) {
    return { ok: false, error: "Poly(dI-dC) volume plus binding buffer exceeds the reaction volume; check stock concentration." };
  }
  const scale = nLanes * 1.1; // 10% overage
  const polyDidcUl = (polyPerLaneUg / stockMgMl) * scale;
  const bindingBufferUl = (rxnVolUl / 10) * scale; // 10x binding buffer

  const tableData: TableData = {
    columns: [`EMSA Competitor Mix (${nLanes} lanes + 10%)`, "Volume (µL)"],
    rows: [
      [`Poly(dI-dC) (${stockMgMl} µg/µL)`, polyDidcUl.toFixed(2)],
      ["10× Binding Buffer", bindingBufferUl.toFixed(2)],
    ],
  };

  return finiteOk({ ok: true, polyDidcUl, bindingBufferUl, tableData });
}
