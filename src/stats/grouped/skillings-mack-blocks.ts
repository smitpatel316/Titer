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
    const weight = Math.sqrt(12 / (ki + 1));
    for (const { j } of present) {
      a[j] += weight * ((ranks.get(j) ?? 0) - (ki + 1) / 2);
      sigma[j][j] += ki - 1;
      for (const { j: l } of present) if (l !== j) sigma[j][l] -= 1;
    }
  }
  // Drop the last treatment (Sigma is singular by construction).
  const sub = sigma.slice(0, k - 1).map((row) => row.slice(0, k - 1));
  const inv = invert(sub);
  if (!inv) return { ok: false, error: "Design is disconnected; Skillings-Mack covariance is singular." };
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
