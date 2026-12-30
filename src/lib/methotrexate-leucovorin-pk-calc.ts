// High-dose methotrexate (HDMTX) elimination half-life, nomogram risk & leucovorin rescue (Roadmap D4-241).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface MtxHalfLifeResult {
  keHr: number;
  halfLifeHr: number;
  clearanceStatus: string;
  tableData: TableData;
}

export function computeMtxEliminationHalfLife(input: {
  c1Um: number;
  c2Um: number;
  deltaTHr: number;
}): Result<MtxHalfLifeResult> {
  const { c1Um, c2Um, deltaTHr } = input ?? {};
  if (
    !Number.isFinite(c1Um) || !Number.isFinite(c2Um) || !Number.isFinite(deltaTHr) ||
    c1Um <= 0 || c2Um <= 0 || c2Um >= c1Um || deltaTHr <= 0
  ) {
    return { ok: false, error: "Require C1 > C2 > 0 µM and Δt > 0 hr." };
  }
  const keHr = (Math.log(c1Um) - Math.log(c2Um)) / deltaTHr;
  const halfLifeHr = Math.LN2 / keHr;
  if (!Number.isFinite(keHr) || !Number.isFinite(halfLifeHr) || keHr <= 0) {
    return { ok: false, error: "Concentrations/time are too extreme to represent the half-life (overflow)." };
  }
  const clearanceStatus =
    halfLifeHr <= 10
      ? "Expected (<10 hr)"
      : halfLifeHr <= 15
        ? "Mildly Delayed (10–15 hr)"
        : "Significantly Delayed (>15 hr)";

  const tableData: TableData = {
    columns: ["HDMTX Elimination Kinetics", "Value"],
    rows: [
      ["Elimination Rate Constant (ke)", `${keHr.toFixed(4)} hr⁻¹`],
      ["Elimination Half-Life (t½)", `${halfLifeHr.toFixed(2)} hr`],
      ["Clearance Tier", clearanceStatus],
    ],
  };

  return finiteOk({ ok: true, keHr, halfLifeHr, clearanceStatus, tableData });
}

export interface MtxNomogramResult {
  riskTier: string;
  thresholdUm: number;
  tableData: TableData;
}

export function computeMtxNomogramRisk(input: {
  hoursPostStart: number;
  mtxLevelUm: number;
}): Result<MtxNomogramResult> {
  const h = input?.hoursPostStart;
  const lvl = input?.mtxLevelUm;
  if (!Number.isFinite(h) || !Number.isFinite(lvl) || h < 24 || h > 96 || lvl < 0) {
    return { ok: false, error: "Require time in [24, 96] hr post-start and MTX level >= 0 µM." };
  }
  // Standard toxic threshold cutoffs: >=10 µM @24h, >=1 µM @48h, >=0.1 µM @72h (log-linear interpolation)
  const thresholdUm = Math.pow(10, 1 - (h - 24) / 24);
  const riskTier =
    lvl >= thresholdUm * 5
      ? "High Toxicity Risk (≥5× threshold)"
      : lvl >= thresholdUm
        ? "Delayed Clearance / Rescue Intensify"
        : lvl <= 0.1
          ? "Cleared (≤0.1 µM)"
          : "Within Expected Decline";

  const tableData: TableData = {
    columns: ["HDMTX Nomogram Risk Check", "Value"],
    rows: [
      [`Expected Upper Threshold (${h} hr)`, `${thresholdUm.toFixed(3)} µM`],
      ["Measured MTX Level", `${lvl.toFixed(3)} µM`],
      ["Risk Classification", riskTier],
    ],
  };

  return finiteOk({ ok: true, thresholdUm, riskTier, tableData });
}

export interface LeucovorinRescueResult {
  doseMgPerM2: number;
  totalDoseMg: number;
  intervalHr: number;
  tableData: TableData;
}

export function computeLeucovorinRescueDose(input: {
  bsaM2: number;
  mtxLevelUm: number;
}): Result<LeucovorinRescueResult> {
  const { bsaM2, mtxLevelUm } = input ?? {};
  if (!Number.isFinite(bsaM2) || bsaM2 <= 0 || bsaM2 > 4 || !Number.isFinite(mtxLevelUm) || mtxLevelUm < 0) {
    return { ok: false, error: "Require BSA in (0, 4] m² and MTX level >= 0 µM." };
  }
  // Standard stratified leucovorin guidance:
  // <0.5 µM: 15 mg/m2 q6h; 0.5–1: 15 mg/m2 q3h (or 30 q6h); 1–5: 100 mg/m2 q6h; >5: 1000 mg/m2 q6h
  let doseMgPerM2 = 15;
  let intervalHr = 6;
  if (mtxLevelUm > 5) {
    doseMgPerM2 = 1000;
    intervalHr = 6;
  } else if (mtxLevelUm >= 1) {
    doseMgPerM2 = 100;
    intervalHr = 6;
  } else if (mtxLevelUm >= 0.5) {
    doseMgPerM2 = 30;
    intervalHr = 6;
  }
  const totalDoseMg = doseMgPerM2 * bsaM2;

  const tableData: TableData = {
    columns: ["Leucovorin Rescue Estimate", "Value"],
    rows: [
      ["Stratified Dose Tier", `${doseMgPerM2} mg/m² q${intervalHr}h`],
      [`Absolute Dose (BSA ${bsaM2.toFixed(2)} m²)`, `${totalDoseMg.toFixed(1)} mg q${intervalHr}h`],
    ],
  };

  return finiteOk({ ok: true, doseMgPerM2, totalDoseMg, intervalHr, tableData });
}
