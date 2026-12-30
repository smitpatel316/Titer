// Unbiased two-sample Gaussian RBF Maximum Mean Discrepancy (Roadmap S2-352).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseGroup(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 3 || tokens.length > 200) return { ok: false, error: `${label}: enter 3 to 200 finite observations.` };
  const values: number[] = [];
  for (const tok of tokens) {
    const v = Number(tok);
    if (!Number.isFinite(v)) return { ok: false, error: `${label}: invalid number "${tok}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export function parseMmdRbfText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Group A on line 1, Group B on line 2." };
  const a = parseGroup(lines[0], "Group A"); if (!a.ok) return a;
  const b = parseGroup(lines[1], "Group B"); if (!b.ok) return b;
  return { ok: true, groupA: a.values, groupB: b.values };
}

export function computeMmdRbfTwoSample(input: { groupA: number[]; groupB: number[] }): Result<{
  mmd2Unbiased: number; mmd: number; sigma: number; tableData: TableData;
}> {
  const { groupA, groupB } = input ?? {};
  if (!Array.isArray(groupA) || !Array.isArray(groupB) || groupA.length < 3 || groupB.length < 3 || groupA.length > 200 || groupB.length > 200 || groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide 3..200 finite values per group." };
  }
  const pooled = [...groupA, ...groupB];
  const dists: number[] = [];
  for (let i = 0; i < pooled.length; i++) {
    for (let j = i + 1; j < pooled.length; j++) {
      const d = Math.abs(pooled[i] - pooled[j]);
      if (d > 0) dists.push(d);
    }
  }
  if (dists.length === 0) return { ok: false, error: "All observations are identical; RBF median bandwidth is zero." };
  dists.sort((a, b) => a - b);
  const mid = Math.floor(dists.length / 2);
  const sigma = dists.length % 2 === 1 ? dists[mid] : 0.5 * (dists[mid - 1] + dists[mid]);
  // (x-y)/sigma form: sigma^2 over/underflows at extreme scales even
  // though the kernel value is scale-invariant.
  const k = (x: number, y: number) => { const z = (x - y) / sigma; return Math.exp(-0.5 * z * z); };
  const m = groupA.length, n = groupB.length;
  let sumXX = 0, sumYY = 0, sumXY = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (i !== j) sumXX += k(groupA[i], groupA[j]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) sumYY += k(groupB[i], groupB[j]);
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) sumXY += k(groupA[i], groupB[j]);
  const mmd2Unbiased = sumXX / (m * (m - 1)) + sumYY / (n * (n - 1)) - (2 * sumXY) / (m * n);
  const mmd = Math.sqrt(Math.max(0, mmd2Unbiased));
  const tableData: TableData = {
    columns: ["RBF MMD Metric", "Value", "Notes"],
    rows: [
      ["MMD² (unbiased)", mmd2Unbiased.toFixed(4), `nA=${m}, nB=${n}`],
      ["MMD = √max(0, MMD²)", mmd.toFixed(4), "Gaussian RBF kernel"],
      ["Median Bandwidth (σ)", sigma.toFixed(4), "Pairwise distance heuristic"],
    ],
  };
  return finiteOk({ ok: true, mmd2Unbiased, mmd, sigma, tableData });
}
