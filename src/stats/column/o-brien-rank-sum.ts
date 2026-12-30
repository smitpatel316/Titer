// O'Brien (1984) global multi-endpoint rank-sum test (Roadmap S2-316).
import type { TableData } from "../../store/types";
import { centralTCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface ObrienRow {
  group: 0 | 1;
  endpoints: number[];
}

export function parseObrienMatrixText(raw: string): Result<{ rows: ObrienRow[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 8) {
    return { ok: false, error: "Enter at least 8 rows (≥4 per group): group(0|1) e1 e2 ..." };
  }
  const rows: ObrienRow[] = [];
  let pCount = -1;
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length < 3) {
      return { ok: false, error: `Row ${i + 1}: need group(0|1) plus at least 2 endpoints.` };
    }
    const g = Number(parts[0]);
    if (g !== 0 && g !== 1) {
      return { ok: false, error: `Row ${i + 1}: group must be 0 or 1.` };
    }
    const endpoints: number[] = [];
    for (let j = 1; j < parts.length; j++) {
      const v = Number(parts[j]);
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Row ${i + 1}: invalid endpoint "${parts[j]}".` };
      }
      endpoints.push(v);
    }
    if (pCount === -1) pCount = endpoints.length;
    else if (endpoints.length !== pCount) {
      return { ok: false, error: `Row ${i + 1}: expected ${pCount} endpoints, got ${endpoints.length}.` };
    }
    rows.push({ group: g, endpoints });
  }
  return finiteOk({ ok: true, rows });
}

function midRanks(vals: number[]): number[] {
  const n = vals.length;
  const order = vals.map((v, idx) => ({ v, idx })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let end = i + 1;
    while (end < n && order[end].v === order[i].v) end++;
    const r = (i + 1 + end) / 2;
    for (let k = i; k < end; k++) ranks[order[k].idx] = r;
    i = end;
  }
  return ranks;
}

export interface ObrienResult {
  n0: number;
  n1: number;
  nEndpoints: number;
  meanScore0: number;
  meanScore1: number;
  tStat: number;
  df: number;
  pValue: number;
  tableData: TableData;
}

export function computeObrienRankSum(input: {
  rows: ObrienRow[];
}): Result<ObrienResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || rows.length < 8) {
    return { ok: false, error: "Provide at least 8 subjects (≥4 per group)." };
  }
  const p = rows[0]?.endpoints?.length ?? 0;
  if (p < 2) {
    return { ok: false, error: "Provide at least 2 endpoints per subject." };
  }
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || (r.group !== 0 && r.group !== 1) || !Array.isArray(r.endpoints) || r.endpoints.length !== p || r.endpoints.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Row ${i + 1}: inconsistent group or endpoint values.` };
    }
  }
  const n = rows.length;
  const scores = new Array<number>(n).fill(0);
  for (let j = 0; j < p; j++) {
    const ranks = midRanks(rows.map((r) => r.endpoints[j]));
    for (let i = 0; i < n; i++) scores[i] += ranks[i];
  }
  const s0 = scores.filter((_, i) => rows[i].group === 0);
  const s1 = scores.filter((_, i) => rows[i].group === 1);
  if (s0.length < 4 || s1.length < 4) {
    return { ok: false, error: "Each group (0 and 1) must have at least 4 subjects." };
  }
  const n0 = s0.length;
  const n1 = s1.length;
  const meanScore0 = s0.reduce((s, v) => s + v, 0) / n0;
  const meanScore1 = s1.reduce((s, v) => s + v, 0) / n1;
  const v0 = s0.reduce((s, v) => s + (v - meanScore0) * (v - meanScore0), 0) / (n0 - 1);
  const v1 = s1.reduce((s, v) => s + (v - meanScore1) * (v - meanScore1), 0) / (n1 - 1);
  const se2 = v0 / n0 + v1 / n1;
  if (se2 <= 1e-12) {
    return { ok: false, error: "Composite rank-sum variance is zero; test is degenerate." };
  }
  const tStat = (meanScore1 - meanScore0) / Math.sqrt(se2);
  const numDf = se2 * se2;
  const denDf = (v0 / n0) * (v0 / n0) / (n0 - 1) + (v1 / n1) * (v1 / n1) / (n1 - 1);
  const df = numDf / denDf;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - centralTCdf(Math.abs(tStat), df))));

  const tableData: TableData = {
    columns: ["O'Brien Rank-Sum Metric", "Value", "Note"],
    rows: [
      ["Group Sizes (n₀ / n₁) & Endpoints", `${n0} / ${n1} (${p})`, "Composite mid-rank sum"],
      ["Mean Score (G0 / G1)", `${meanScore0.toFixed(2)} / ${meanScore1.toFixed(2)}`, "Higher = larger ranks"],
      ["Welch t / df", `${tStat.toFixed(4)} / ${df.toFixed(2)}`, "Satterthwaite"],
      ["Two-sided p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, n0, n1, nEndpoints: p, meanScore0, meanScore1, tStat, df, pValue, tableData });
}
