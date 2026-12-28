// VanderWeele-Ding (2017) E-Value Sensitivity Analysis & Confounding Bias Factor (Roadmap S2-179).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function eValueFromRr(rr: number): number {
  const r = rr < 1 ? 1 / rr : rr;
  return r + Math.sqrt(r * (r - 1));
}

export interface RrEvalueResult {
  eValuePoint: number;
  eValueCi: number | null;
  biasFactor: number | null;
  rrAdjusted: number | null;
  tableData: TableData;
}

export function computeRrEvalue(input: {
  rr: number;
  ciLimit?: number;
  rrUd?: number;
  rrEu?: number;
}): Result<RrEvalueResult> {
  const { rr, ciLimit, rrUd, rrEu } = input ?? {};
  if (!Number.isFinite(rr) || rr <= 0) return { ok: false, error: "RR/OR must be finite and > 0." };
  if (ciLimit !== undefined && (!Number.isFinite(ciLimit) || ciLimit <= 0)) return { ok: false, error: "ciLimit must be > 0." };
  const hasBias = rrUd !== undefined || rrEu !== undefined;
  if (hasBias && (rrUd === undefined || rrEu === undefined || !Number.isFinite(rrUd) || !Number.isFinite(rrEu) || rrUd < 1 || rrEu < 1)) {
    return { ok: false, error: "Confounder strengths rrUd and rrEu must both be >= 1." };
  }
  if (rr > 1e150 || rr < 1e-150) return { ok: false, error: "RR magnitude too large for a finite E-value." };
  const eValuePoint = eValueFromRr(rr);
  let eValueCi: number | null = null;
  if (ciLimit !== undefined) {
    // If CI crosses 1, E-value for CI is 1
    eValueCi = (rr >= 1 && ciLimit <= 1) || (rr < 1 && ciLimit >= 1) ? 1 : eValueFromRr(ciLimit);
  }
  const biasFactor = hasBias ? (rrUd! * rrEu!) / (rrUd! + rrEu! - 1) : null;
  const rrAdjusted = biasFactor !== null ? (rr >= 1 ? rr / biasFactor : rr * biasFactor) : null;
  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["E-value (point estimate)", eValuePoint.toFixed(3), `RR = ${rr}`],
      ["E-value (CI bound)", eValueCi === null ? "—" : eValueCi.toFixed(3), ciLimit !== undefined ? `CI = ${ciLimit}` : "Not supplied"],
      ["Bias factor B(UD, EU)", biasFactor === null ? "—" : biasFactor.toFixed(3), hasBias ? `UD=${rrUd}, EU=${rrEu}` : "Not supplied"],
      ["Bias-adjusted RR", rrAdjusted === null ? "—" : rrAdjusted.toFixed(3), "Ding–VanderWeele"],
    ],
  };
  return { ok: true, eValuePoint, eValueCi, biasFactor, rrAdjusted, tableData };
}

export interface SmdHrEvalueResult {
  approxRr: number;
  eValue: number;
  source: "smd" | "hr-rare" | "hr-common";
  tableData: TableData;
}

export function computeSmdHrEvalue(input: {
  source?: string;
  value: number;
}): Result<SmdHrEvalueResult> {
  const { source = "smd", value } = input ?? {};
  if (source !== "smd" && source !== "hr-rare" && source !== "hr-common") {
    return { ok: false, error: "source must be one of smd, hr-rare, hr-common." };
  }
  if (!Number.isFinite(value)) return { ok: false, error: "value must be finite." };
  let approxRr: number;
  if (source === "smd") {
    approxRr = Math.exp(0.91 * value);
  } else {
    if (value <= 0) return { ok: false, error: "Hazard ratio must be > 0." };
    approxRr = source === "hr-rare" ? value : (1 - Math.pow(0.5, Math.sqrt(value))) / (1 - Math.pow(0.5, Math.sqrt(1 / value)));
  }
  if (!Number.isFinite(approxRr) || approxRr <= 0) return { ok: false, error: "Approximate RR is not finite for this input." };
  const eValue = eValueFromRr(approxRr);
  if (!Number.isFinite(eValue)) return { ok: false, error: "E-value is not finite for this input." };
  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Source scale", source],
      ["Approximate RR", approxRr.toFixed(3)],
      ["E-value", eValue.toFixed(3)],
    ],
  };
  return { ok: true, approxRr, eValue, source, tableData };
}
