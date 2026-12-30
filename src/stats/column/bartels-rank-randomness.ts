// Bartels rank version of von Neumann's ratio test for randomness (Roadmap S2-287).
import type { TableData } from "../../store/types";
import { regularizedIncompleteGammaQ } from "../distributions";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseSeriesText(raw: string): Result<{ values: number[] }> {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length < 5) {
    return { ok: false, error: "Enter at least 5 finite numeric observations in sequence order." };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `Invalid numeric token at position ${i + 1}: "${tokens[i]}".` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

export interface BartelsResult {
  n: number;
  nm: number;
  rvn: number;
  zStat: number;
  pValue: number;
  direction: string;
  tableData: TableData;
}

export function computeBartelsRankRandomness(input: {
  values: number[];
}): Result<BartelsResult> {
  const values = input?.values;
  if (!Array.isArray(values) || values.length < 5) {
    return { ok: false, error: "Provide at least 5 finite observations in sequence order." };
  }
  if (values.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n = values.length;
  const indexed = values.map((v, idx) => ({ v, idx })).sort((a, b) => a.v - b.v);
  if (indexed[0].v === indexed[n - 1].v) {
    return { ok: false, error: "Series is constant (no rank variation)." };
  }
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const mid = (i + 1 + j + 1) / 2;
    for (let k = i; k <= j; k++) ranks[indexed[k].idx] = mid;
    i = j + 1;
  }

  let nm = 0;
  for (let k = 0; k < n - 1; k++) {
    const d = ranks[k] - ranks[k + 1];
    nm += d * d;
  }
  const rBar = (n + 1) / 2;
  let denom = 0;
  for (let k = 0; k < n; k++) {
    const d = ranks[k] - rBar;
    denom += d * d;
  }
  if (denom <= 1e-15) {
    return { ok: false, error: "Rank sum of squares is zero." };
  }
  const rvn = nm / denom;
  const varRvn = (4 * (n - 2) * (5 * n * n - 2 * n - 9)) / (5 * n * (n + 1) * (n - 1) * (n - 1));
  const zStat = (rvn - 2) / Math.sqrt(varRvn);
  // Upper-tail form: 2*(1-Phi(|z|)) cancels to exact 0 for |z| >~ 8.3.
  const pValue = Math.min(1, regularizedIncompleteGammaQ(0.5, (zStat * zStat) / 2));
  const direction = pValue >= 0.05 ? "Random (H₀ retained)" : rvn < 2 ? "Trend / positive autocorr." : "Systematic oscillation";

  const tableData: TableData = {
    columns: ["Bartels Rank Randomness", "Value", "Note"],
    rows: [
      ["Sequence Length (n)", `${n}`, "Midrank ties"],
      ["NM / RVN Ratio", `${nm.toFixed(2)} / ${rvn.toFixed(4)}`, "H₀ center = 2.0"],
      ["Standardized z-statistic", zStat.toFixed(4), `SD = ${Math.sqrt(varRvn).toFixed(4)}`],
      ["Two-sided p-value", pValue < 0.00001 ? "<0.00001" : pValue.toFixed(5), direction],
    ],
  };

  return finiteOk({ ok: true, n, nm, rvn, zStat, pValue, direction, tableData });
}
