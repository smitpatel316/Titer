// CLSI EP29-A measurement uncertainty budget vs TEa (Roadmap S2-320).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
// Display helper: a small nonzero value must not render as zero
// (sweep195 display-zeroing bundle); fall back to 3 significant
// figures when fixed decimals would erase it.
function fmt(v: number, digits: number): string {
  if (v !== 0 && Math.abs(v) < 0.5 * 10 ** -digits) return v.toPrecision(3);
  return v.toFixed(digits);
}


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
  // Sweep195: unscaled squares underflow (u=1e-200 read "at least
  // one component must be > 0") and overflow (u=1e200). Scale by
  // the largest component; shares are scale invariant.
  const uScale = Math.max(uRw, uCal, uBias);
  if (uScale <= 0) {
    return { ok: false, error: "At least one uncertainty component must be > 0." };
  }
  const sRw = uRw / uScale;
  const sCal = uCal / uScale;
  const sBias = uBias / uScale;
  const vTot = sRw * sRw + sCal * sCal + sBias * sBias;
  const combinedU = uScale * Math.sqrt(vTot);
  const expandedU = k * combinedU;
  const pctRw = ((sRw * sRw) / vTot) * 100;
  const pctCal = ((sCal * sCal) / vTot) * 100;
  const pctBias = ((sBias * sBias) / vTot) * 100;
  const pctTea = (expandedU / tea) * 100;
  const pass = expandedU <= tea;

  const tableData: TableData = {
    columns: ["CLSI EP29 Uncertainty Budget", "Value", "Share / Criterion"],
    rows: [
      ["u_Rw / u_cal / u_bias", `${fmt(uRw, 3)} / ${fmt(uCal, 3)} / ${fmt(uBias, 3)}`, `${fmt(pctRw, 1)}% / ${fmt(pctCal, 1)}% / ${fmt(pctBias, 1)}% var`],
      ["Combined u_c", fmt(combinedU, 4), "RSS propagation"],
      [`Expanded U (k=${k})`, fmt(expandedU, 4), `${fmt(pctTea, 1)}% of TEa (${tea})`],
      ["Budget Verdict", pass ? "PASS" : "EXCEEDS TEa", pass ? "U <= TEa" : "U > TEa"],
    ],
  };

  return finiteOk({ ok: true, combinedU, expandedU, pctRw, pctCal, pctBias, pctTea, pass, tableData });
}
