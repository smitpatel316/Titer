// Bacterial endotoxin (LAL) limit, maximum valid dilution and dilution
// check (Roadmap D4-161). K = 5 EU/kg/h IV (0.2 intrathecal).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const finite = (vals: number[]) => vals.every(Number.isFinite);
const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface EndotoxinLimitResult { limitEuMg: number; tableData: TableData }
export function computeEndotoxinLimit(input: { maxDoseMgKgH: number; kEuKgH?: number }): Result<EndotoxinLimitResult> {
  const maxDoseMgKgH = input?.maxDoseMgKgH;
  const kEuKgH = input?.kEuKgH ?? 5;
  if ([maxDoseMgKgH, kEuKgH].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Maximum dose and K must be positive." };
  }
  const limitEuMg = kEuKgH / maxDoseMgKgH;
  if (!finite([limitEuMg])) return { ok: false, error: NOT_FINITE };
  return { ok: true, limitEuMg, tableData: {
    columns: ["Endotoxin limit", "Value"],
    rows: [["Endotoxin limit EL = K/M", `${limitEuMg.toPrecision(4)} EU/mg`],
           ["Assumptions", `K=${kEuKgH} EU/kg/h (IV; intrathecal K=0.2), M=${maxDoseMgKgH} mg/kg/h`]],
  } };
}

export interface MvdResult { mvd: number; tableData: TableData }
export function computeEndotoxinMvd(input: { limitEuMg: number; concentrationMgMl?: number; lambdaEuMl?: number }): Result<MvdResult> {
  const limitEuMg = input?.limitEuMg;
  const concentrationMgMl = input?.concentrationMgMl ?? 10;
  const lambdaEuMl = input?.lambdaEuMl ?? 0.03;
  if ([limitEuMg, concentrationMgMl, lambdaEuMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Limit, concentration and lysate sensitivity must be positive." };
  }
  const mvd = (limitEuMg * concentrationMgMl) / lambdaEuMl;
  if (!finite([mvd])) return { ok: false, error: NOT_FINITE };
  return { ok: true, mvd, tableData: {
    columns: ["Endotoxin maximum valid dilution", "Value"],
    rows: [["MVD = EL*C/lambda", `${mvd.toFixed(1)}-fold`],
           ["Assumptions", `C=${concentrationMgMl} mg/mL, lambda=${lambdaEuMl} EU/mL`]],
  } };
}

export interface DilutionCheckResult { mvd: number; valid: boolean; tableData: TableData }
export function computeEndotoxinDilutionCheck(input: { dilution: number; limitEuMg?: number; concentrationMgMl?: number; lambdaEuMl?: number }): Result<DilutionCheckResult> {
  const dilution = input?.dilution;
  const limitEuMg = input?.limitEuMg ?? 0.5;
  const concentrationMgMl = input?.concentrationMgMl ?? 10;
  const lambdaEuMl = input?.lambdaEuMl ?? 0.03;
  if ([dilution, limitEuMg, concentrationMgMl, lambdaEuMl].some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Dilution, limit, concentration and sensitivity must be positive." };
  }
  if (dilution < 1) return { ok: false, error: "Dilution factor must be at least 1." };
  const mvd = (limitEuMg * concentrationMgMl) / lambdaEuMl;
  const valid = dilution <= mvd;
  if (!finite([mvd])) return { ok: false, error: NOT_FINITE };
  return { ok: true, mvd, valid, tableData: {
    columns: ["Endotoxin dilution check", "Value"],
    rows: [["Verdict", valid ? "VALID (dilution <= MVD)" : "INVALID (dilution exceeds MVD)"],
           ["MVD", `${mvd.toFixed(1)}-fold`],
           ["Assumptions", `EL=${limitEuMg} EU/mg, C=${concentrationMgMl} mg/mL, lambda=${lambdaEuMl} EU/mL`]],
  } };
}
