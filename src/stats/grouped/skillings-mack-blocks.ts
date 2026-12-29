// Skillings-Mack test: Friedman generalization for incomplete block
// designs with arbitrary missing treatment cells (Roadmap S2-215).
import type { TableData } from "../../store/types";
import { centralChiSquareCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseIncompleteBlocksText(raw: string): Result<{ blocks: (number | null)[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const blocks: (number | null)[][] = [];
  let width = -1;
  for (let i = 0; i < lines.length; i++) {
    const toks = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (width === -1) width = toks.length;
    if (toks.length !== width) return { ok: false, error: `Block row ${i + 1} has ${toks.length} cells; expected ${width}. Use NA for missing.` };
    const row: (number | null)[] = [];
    for (const t of toks) {
      if (/^(na|n\/a|\.|null|missing)$/i.test(t)) { row.push(null); continue; }
      if (/^(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
        return { ok: false, error: `Block row ${i + 1} contains an invalid value "${t}".` };
      }
      row.push(Number(t));
    }
    if (row.filter((v) => v !== null).length < 2) {
      return { ok: false, error: `Block row ${i + 1} needs at least 2 observed treatments.` };
    }
    blocks.push(row);
  }
  if (blocks.length < 3 || width < 3) return { ok: false, error: "Provide at least 3 blocks and 3 treatments (NA for missing cells)." };
  return { ok: true, blocks };
}

function invert(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    if (Math.abs(aug[pivot][col]) < 1e-12) return null;
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const d = aug[col][col];
    aug[col] = aug[col].map((v) => v / d);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = aug[r][col];
      if (f !== 0) aug[r] = aug[r].map((v, c) => v - f * aug[col][c]);
    }
  }
  return aug.map((row) => row.slice(n));
}

export interface SkillingsMackResult {
  blocks: number;
  treatments: number;
  statistic: number;
  df: number;
  pValue: number;
  adjustedRankSums: number[];
  tableData: TableData;
}

export function computeSkillingsMack(input: { blocks: (number | null)[][] }): Result<SkillingsMackResult> {
  const blocks = input?.blocks;
  if (!Array.isArray(blocks) || blocks.length < 3 || !Array.isArray(blocks[0]) || blocks[0].length < 3) {
    return { ok: false, error: "Provide at least 3 blocks and 3 treatments." };
  }
  const k = blocks[0].length;
  if (blocks.some((b) => !Array.isArray(b) || b.length !== k)) {
    return { ok: false, error: "Every block must have the same number of treatment cells (null for missing)." };
  }
  if (blocks.some((b) => b.some((v) => v !== null && !Number.isFinite(v)))) {
    return { ok: false, error: "Observed values must be finite numbers (null for missing)." };
  }
  if (k > 200 || blocks.length * k > 100000) {
    return { ok: false, error: "Provide at most 200 treatments and 100000 block cells (covariance inversion is O(k^3))." };
  }
  const observedPerTreatment = Array.from({ length: k }, (_, j) => blocks.filter((b) => b[j] !== null).length);
  if (observedPerTreatment.some((c) => c < 2)) {
    return { ok: false, error: "Every treatment must be observed in at least 2 blocks." };
  }

  const a = new Array<number>(k).fill(0);
  const sigma = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (const block of blocks) {
    const present = block.map((v, j) => ({ v, j })).filter((x) => x.v !== null) as { v: number; j: number }[];
    const ki = present.length;
    if (ki < 2) return { ok: false, error: "Every block needs at least 2 observed treatments." };
    const sorted = [...present].sort((x, y) => x.v - y.v);
    const ranks = new Map<number, number>();
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1].v === sorted[i].v) j++;
      const avg = (i + 1 + (j + 1)) / 2;
      for (let m = i; m <= j; m++) ranks.set(sorted[m].j, avg);
      i = j + 1;
    }
    // Conditional (tie-corrected) covariance: average ranks have smaller
    // spread than 1..ki, so the no-ties Sigma overstates variance and
    // deflates the statistic whenever a block contains ties (an
    // all-tied block must contribute nothing). Factor = 1 - sum(t^3-t)
    // / (ki^3-ki) over tie groups in this block (sweep 186).
    let tieSum = 0;
    {
      let i2 = 0;
      while (i2 < sorted.length) {
        let j2 = i2;
        while (j2 + 1 < sorted.length && sorted[j2 + 1].v === sorted[i2].v) j2++;
        const t = j2 - i2 + 1;
        if (t > 1) tieSum += t ** 3 - t;
        i2 = j2 + 1;
      }
    }
    const tieFactor = ki > 1 ? 1 - tieSum / (ki ** 3 - ki) : 0;
    const weight = Math.sqrt(12 / (ki + 1));
    for (const { j } of present) {
      a[j] += weight * ((ranks.get(j) ?? 0) - (ki + 1) / 2);
      sigma[j][j] += tieFactor * (ki - 1);
      for (const { j: l } of present) if (l !== j) sigma[j][l] -= tieFactor;
    }
  }
  // Drop the last treatment (Sigma is singular by construction).
  const sub = sigma.slice(0, k - 1).map((row) => row.slice(0, k - 1));
  const inv = invert(sub);
  if (!inv) {
    // Every block fully tied: no information, statistic 0 / p = 1
    // rather than a spurious "disconnected" verdict.
    if (a.every((v) => v === 0) && sigma.every((row) => row.every((v) => v === 0))) {
      const tableData: TableData = {
        columns: ["Skillings-Mack", "Value"],
        rows: [
          ["Blocks / treatments", `${blocks.length} / ${k}`],
          ["SM statistic (chi-square)", "0.000"],
          ["df", String(k - 1)],
          ["P value", (1).toExponential(3)],
          ["Adjusted rank sums", a.map((v) => v.toFixed(2)).join(", ")],
        ],
      };
      return { ok: true, blocks: blocks.length, treatments: k, statistic: 0, df: k - 1, pValue: 1, adjustedRankSums: a, tableData };
    }
    return { ok: false, error: "Design is disconnected; Skillings-Mack covariance is singular." };
  }
  let statistic = 0;
  for (let i = 0; i < k - 1; i++) {
    for (let j = 0; j < k - 1; j++) statistic += a[i] * inv[i][j] * a[j];
  }
  statistic = Math.max(0, statistic);
  const df = k - 1;
  const pValue = 1 - centralChiSquareCdf(statistic, df);

  const tableData: TableData = {
    columns: ["Skillings-Mack", "Value"],
    rows: [
      ["Blocks / treatments", `${blocks.length} / ${k}`],
      ["SM statistic (chi-square)", statistic.toFixed(3)],
      ["df", String(df)],
      ["P value", pValue.toExponential(3)],
      ["Adjusted rank sums", a.map((v) => v.toFixed(2)).join(", ")],
    ],
  };
  return { ok: true, blocks: blocks.length, treatments: k, statistic, df, pValue, adjustedRankSums: a, tableData };
}
