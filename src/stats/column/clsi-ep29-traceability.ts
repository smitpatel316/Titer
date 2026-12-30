// CLSI EP29-A measurement uncertainty budget vs TEa (Roadmap S2-320).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface ClsiEp29Result {
  combinedU: number;
  expandedU: number;
  pctRw: number;
  pctCal: number;
  pctBias: number;
  pctTea: number;
  pass: boolean;
  tableData: TableData;
}

export function computeClsiEp29Traceability(input: {
  uRw: number;
  uCal: number;
  uBias: number;
  tea: number;
  coverageK?: number;
}): Result<ClsiEp29Result> {
  const { uRw, uCal, uBias, tea } = input ?? {};
  const k = input?.coverageK ?? 2;
  if (
    ![uRw, uCal, uBias, tea, k].every(Number.isFinite) ||
    uRw < 0 || uCal < 0 || uBias < 0 || tea <= 0 || k <= 0
  ) {
    return { ok: false, error: "Require uRw/uCal/uBias >= 0, TEa > 0, and coverage factor k > 0." };
  }
  const vTot = uRw * uRw + uCal * uCal + uBias * uBias;
  if (vTot <= 0) {
    return { ok: false, error: "At least one uncertainty component must be > 0." };
  }
  const combinedU = Math.sqrt(vTot);
  const expandedU = k * combinedU;
  const pctRw = ((uRw * uRw) / vTot) * 100;
  const pctCal = ((uCal * uCal) / vTot) * 100;
  const pctBias = ((uBias * uBias) / vTot) * 100;
  const pctTea = (expandedU / tea) * 100;
  const pass = expandedU <= tea;

  const tableData: TableData = {
    columns: ["CLSI EP29 Uncertainty Budget", "Value", "Share / Criterion"],
    rows: [
      ["u_Rw / u_cal / u_bias", `${uRw.toFixed(3)} / ${uCal.toFixed(3)} / ${uBias.toFixed(3)}`, `${pctRw.toFixed(0)}% / ${pctCal.toFixed(0)}% / ${pctBias.toFixed(0)}% var`],
      ["Combined u_c", combinedU.toFixed(4), "RSS propagation"],
      [`Expanded U (k=${k})`, expandedU.toFixed(4), `${pctTea.toFixed(1)}% of TEa (${tea})`],
      ["Budget Verdict", pass ? "PASS" : "EXCEEDS TEa", pass ? "U <= TEa" : "U > TEa"],
    ],
  };

  return finiteOk({ ok: true, combinedU, expandedU, pctRw, pctCal, pctBias, pctTea, pass, tableData });
}
