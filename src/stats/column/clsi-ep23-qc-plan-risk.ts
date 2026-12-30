// CLSI EP23-A / Parvin E(Nuf) QC risk planner (Roadmap S2-308).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp23Result {
  sigma: number;
  deltaSeCrit: number;
  expectedNuf: number;
  riskTier: string;
  tableData: TableData;
}

export function computeClsiEp23QcPlanRisk(input: {
  teaPct: number;
  biasPct: number;
  cvPct: number;
  patientsPerQcRun?: number;
  ped?: number; // probability of error detection
}): Result<ClsiEp23Result> {
  const teaPct = input?.teaPct;
  const biasPct = input?.biasPct;
  const cvPct = input?.cvPct;
  const patientsPerQcRun = input?.patientsPerQcRun ?? 50;
  const ped = input?.ped ?? 0.9;

  if (!Number.isFinite(teaPct) || teaPct <= 0) {
    return { ok: false, error: "Allowable total error (TEa %) must be finite and > 0." };
  }
  if (!Number.isFinite(biasPct)) {
    return { ok: false, error: "Observed bias (%) must be finite." };
  }
  if (!Number.isFinite(cvPct) || cvPct <= 0) {
    return { ok: false, error: "Imprecision CV (%) must be finite and > 0." };
  }
  if (!Number.isFinite(patientsPerQcRun) || patientsPerQcRun < 1) {
    return { ok: false, error: "Patients per QC run must be >= 1." };
  }
  if (!Number.isFinite(ped) || ped <= 0 || ped > 1) {
    return { ok: false, error: "Error detection probability Ped must lie in (0, 1]." };
  }

  const sigma = (teaPct - Math.abs(biasPct)) / cvPct;
  const deltaSeCrit = sigma - 1.65;
  // Standard Parvin run-length approximation for expected unreliable final results prior to detection
  const expectedNuf = (patientsPerQcRun * (1 - ped)) / ped;
  const riskTier =
    expectedNuf <= 1
      ? "Low Risk (≤1)"
      : expectedNuf <= 5
        ? "Moderate Risk (1–5)"
        : "High Risk (>5)";

  const tableData: TableData = {
    columns: ["CLSI EP23 QC Risk Metric", "Value", "Note"],
    rows: [
      ["Six Sigma Metric (σ)", sigma.toFixed(2), `TEa=${teaPct}%, |Bias|=${Math.abs(biasPct)}%, CV=${cvPct}%`],
      ["Critical Systematic Error (ΔSEc)", deltaSeCrit.toFixed(2), "σ − 1.65"],
      ["Expected Unreliable Results E(Nuf)", expectedNuf.toFixed(2), `N=${patientsPerQcRun}, Ped=${ped}`],
      ["Risk Tier", riskTier, sigma >= 6 ? "World Class" : sigma >= 4 ? "Good" : "Monitor closely"],
    ],
  };

  return finiteOk({ ok: true, sigma, deltaSeCrit, expectedNuf, riskTier, tableData });
}
