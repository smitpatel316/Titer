// Oxygenation indices: alveolar-arterial (A-a) gradient from the
// alveolar gas equation, PaO2/FiO2 (P/F) ratio with Berlin-style
// bands, and oxygenation index (Roadmap D4-181).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface AaResult { aaGradient: number; alveolarPo2: number; tableData: TableData }
export function computeAaGradient(input: {
  pao2MmHg: number; fio2?: number; paco2MmHg?: number; barometricMmHg?: number;
}): Result<AaResult> {
  const pao2 = input?.pao2MmHg;
  const fio2 = input?.fio2 ?? 0.21;
  const paco2 = input?.paco2MmHg ?? 40;
  const patm = input?.barometricMmHg ?? 760;
  if (![pao2, paco2, patm].every((v) => Number.isFinite(v) && v > 0)
    || !Number.isFinite(fio2) || fio2 <= 0 || fio2 > 1) {
    return { ok: false, error: "PaO2/PaCO2/pressure must be positive and FiO2 in (0, 1]." };
  }
  const alveolarPo2 = fio2 * (patm - 47) - paco2 / 0.8;
  const aaGradient = alveolarPo2 - pao2;
  if (![alveolarPo2, aaGradient].every(Number.isFinite)) return { ok: false, error: NOT_FINITE };
  return { ok: true, aaGradient, alveolarPo2, tableData: {
    columns: ["A-a gradient", "Value"],
    rows: [["A-a gradient", `${aaGradient.toPrecision(4)} mmHg (alveolar PO2 ${alveolarPo2.toPrecision(4)})`],
           ["Assumptions", `PaO2 ${pao2} mmHg; FiO2 ${fio2}; PaCO2 ${paco2} mmHg; barometric ${patm} mmHg; RQ 0.8, water vapour 47 mmHg${aaGradient < 0 ? "; warning: PaO2 exceeds calculated alveolar PO2, check FiO2/pressure/PaCO2 inputs" : ""}`]],
  } };
}

export interface PfResult { pfRatio: number; band: string; tableData: TableData }
export function computePfRatio(input: { pao2MmHg: number; fio2?: number }): Result<PfResult> {
  const pao2 = input?.pao2MmHg;
  const fio2 = input?.fio2 ?? 0.4;
  if (!Number.isFinite(pao2) || pao2 <= 0 || !Number.isFinite(fio2) || fio2 <= 0 || fio2 > 1) {
    return { ok: false, error: "PaO2 must be positive and FiO2 in (0, 1]." };
  }
  const pfRatio = pao2 / fio2;
  const band = pfRatio > 300 ? "no ARDS range" : pfRatio > 200 ? "mild ARDS range"
    : pfRatio > 100 ? "moderate ARDS range" : "severe ARDS range";
  if (!Number.isFinite(pfRatio)) return { ok: false, error: NOT_FINITE };
  return { ok: true, pfRatio, band, tableData: {
    columns: ["PaO2/FiO2 ratio", "Value"],
    rows: [["P/F ratio", `${pfRatio.toPrecision(4)} mmHg (${band})`],
           ["Assumptions", `PaO2 ${pao2} mmHg; FiO2 ${fio2}; Berlin bands assume PEEP/CPAP >= 5 cmH2O`]],
  } };
}

export interface OiResult { oxygenationIndex: number; tableData: TableData }
export function computeOxygenationIndex(input: {
  meanAirwayPressureCmH2o: number; fio2?: number; pao2MmHg?: number;
}): Result<OiResult> {
  const map = input?.meanAirwayPressureCmH2o;
  const fio2 = input?.fio2 ?? 0.6;
  const pao2 = input?.pao2MmHg ?? 80;
  if (![map, pao2].every((v) => Number.isFinite(v) && v > 0)
    || !Number.isFinite(fio2) || fio2 <= 0 || fio2 > 1) {
    return { ok: false, error: "Mean airway pressure and PaO2 must be positive; FiO2 in (0, 1]." };
  }
  const oxygenationIndex = (map / pao2) * fio2 * 100;
  if (!Number.isFinite(oxygenationIndex)) return { ok: false, error: NOT_FINITE };
  return { ok: true, oxygenationIndex, tableData: {
    columns: ["Oxygenation index", "Value"],
    rows: [["Oxygenation index", oxygenationIndex.toPrecision(4)],
           ["Assumptions", `Mean airway pressure ${map} cmH2O; FiO2 ${fio2}; PaO2 ${pao2} mmHg`]],
  } };
}
