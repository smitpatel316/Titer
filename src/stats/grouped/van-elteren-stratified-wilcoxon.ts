// Van Elteren test: stratified Wilcoxon rank-sum with 1/(N+1) stratum
// weights (Roadmap S2-219).
import type { TableData } from "../../store/types";
import { normalCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStratifiedWilcoxonText(raw: string): Result<{ strata: { a: number[]; b: number[] }[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4 || lines.length % 2 !== 0) {
    return { ok: false, error: "Provide stratum pairs: an 'A: ...' row then a 'B: ...' row per stratum (at least 2 strata)." };
  }
  const strata: { a: number[]; b: number[] }[] = [];
  for (let i = 0; i < lines.length; i += 2) {
    const parseRow = (line: string, label: string): number[] | string => {
      // A colon label, when present, must match the expected arm; a
      // swapped "B:"/"A:" pair must not silently flip the statistic.
      if (line.includes(":")) {
        const prefix = line.slice(0, line.indexOf(":")).trim();
        if (/^[ab]$/i.test(prefix) && prefix.toUpperCase() !== label) {
          return `Expected an '${label}:' row but found '${prefix}:'; rows must alternate A then B per stratum.`;
        }
      }
      const body = line.includes(":") ? line.slice(line.indexOf(":") + 1) : line;
      const toks = body.split(/[,;\t\s]+/).filter(Boolean);
      if (toks.length < 2) return `${label} row needs at least 2 values.`;
      const vals: number[] = [];
      for (const t of toks) {
        if (/^(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) return `${label} row contains an invalid value "${t}".`;
        vals.push(Number(t));
      }
      return vals;
    };
    const a = parseRow(lines[i], "A");
    if (typeof a === "string") return { ok: false, error: a };
    const b = parseRow(lines[i + 1], "B");
    if (typeof b === "string") return { ok: false, error: b };
    strata.push({ a, b });
  }
  return { ok: true, strata };
}

export interface VanElterenResult {
  strata: number;
  statistic: number;
  z: number;
  pTwoSided: number;
  tableData: TableData;
}

export function computeVanElteren(input: { strata: { a: number[]; b: number[] }[] }): Result<VanElterenResult> {
  const strata = input?.strata;
  if (!Array.isArray(strata) || strata.length < 2
      || strata.some((s) => !Array.isArray(s?.a) || !Array.isArray(s?.b) || s.a.length < 2 || s.b.length < 2)) {
    return { ok: false, error: "Provide at least 2 strata, each with at least 2 values per arm." };
  }
  if (strata.some((s) => [...s.a, ...s.b].some((v) => !Number.isFinite(v)))) {
    return { ok: false, error: "All values must be finite." };
  }
  let statistic = 0;
  let variance = 0;
  for (const { a, b } of strata) {
    const na = a.length;
    const nb = b.length;
    const n = na + nb;
    const pooled = [...a.map((v) => ({ v, arm: 0 })), ...b.map((v) => ({ v, arm: 1 }))]
      .sort((x, y) => x.v - y.v);
    const ranks = new Array<number>(n);
    let tieTerm = 0;
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && pooled[j + 1].v === pooled[i].v) j++;
      const t = j - i + 1;
      if (t > 1) tieTerm += t ** 3 - t;
      const avg = (i + 1 + (j + 1)) / 2;
      for (let m = i; m <= j; m++) ranks[m] = avg;
      i = j + 1;
    }
    let rankSumA = 0;
    pooled.forEach((entry, idx) => { if (entry.arm === 0) rankSumA += ranks[idx]; });
    const expected = (na * (n + 1)) / 2;
    const varW = (na * nb * (n + 1)) / 12 - (na * nb * tieTerm) / (12 * n * (n - 1));
    const weight = 1 / (n + 1);
    statistic += weight * (rankSumA - expected);
    variance += weight * weight * varW;
  }
  if (!(variance > 0)) return { ok: false, error: "Stratified rank variance is zero (all values tied)." };
  const z = statistic / Math.sqrt(variance);
  const pTwoSided = Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
  const tableData: TableData = {
    columns: ["Van Elteren stratified Wilcoxon", "Value"],
    rows: [
      ["Strata", String(strata.length)],
      ["Weighted statistic T", statistic.toFixed(4)],
      ["z", z.toFixed(3)],
      ["P value (two-sided)", pTwoSided.toExponential(3)],
    ],
  };
  return { ok: true, strata: strata.length, statistic, z, pTwoSided, tableData };
}
