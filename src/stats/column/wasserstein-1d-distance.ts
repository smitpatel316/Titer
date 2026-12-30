// Exact 1D Wasserstein-1 (Earth Mover's) distance (Roadmap S2-345).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseGroup(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 3) {
    return { ok: false, error: `${label}: enter at least 3 finite observations.` };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = Number(tokens[i]);
    if (!Number.isFinite(v)) {
      return { ok: false, error: `${label}: invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(v);
  }
  return { ok: true, values };
}

export function parseWassersteinText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines: Group A on line 1, Group B on line 2." };
  }
  const a = parseGroup(lines[0], "Group A");
  if (!a.ok) return a;
  const b = parseGroup(lines[1], "Group B");
  if (!b.ok) return b;
  return { ok: true, groupA: a.values, groupB: b.values };
}

export interface WassersteinResult {
  w1: number;
  normalizedW1: number | null;
  meanShift: number;
  pooledSd: number;
  tableData: TableData;
}

export function computeWasserstein1dDistance(input: {
  groupA: number[];
  groupB: number[];
}): Result<WassersteinResult> {
  const { groupA, groupB } = input ?? {};
  if (
    !Array.isArray(groupA) || !Array.isArray(groupB) ||
    groupA.length < 3 || groupB.length < 3 ||
    groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))
  ) {
    return { ok: false, error: "Provide at least 3 finite values in each group." };
  }
  const a = [...groupA].sort((x, y) => x - y);
  const b = [...groupB].sort((x, y) => x - y);
  const nA = a.length, nB = b.length;
  const allPts = [...a, ...b].sort((x, y) => x - y);
  let i = 0, j = 0, w1 = 0;
  for (let k = 0; k < allPts.length - 1; k++) {
    const x = allPts[k];
    const nextX = allPts[k + 1];
    while (i < nA && a[i] <= x) i++;
    while (j < nB && b[j] <= x) j++;
    const dx = nextX - x;
    if (dx > 0) {
      w1 += Math.abs(i / nA - j / nB) * dx;
    }
  }
  const mA = a.reduce((s, v) => s + v, 0) / nA;
  const mB = b.reduce((s, v) => s + v, 0) / nB;
  const vA = a.reduce((s, v) => s + (v - mA) ** 2, 0) / (nA - 1);
  const vB = b.reduce((s, v) => s + (v - mB) ** 2, 0) / (nB - 1);
  const pooledSd = Math.sqrt(((nA - 1) * vA + (nB - 1) * vB) / (nA + nB - 2));
  const normalizedW1 = pooledSd > 0 ? w1 / pooledSd : w1 === 0 ? 0 : null; // sweep196: constant groups apart have undefined (not zero) normalized W1
  const meanShift = mA - mB;

  const tableData: TableData = {
    columns: ["Wasserstein-1D Metric", "Value", "Notes"],
    rows: [
      ["Wasserstein-1 (W₁)", w1.toFixed(4), `nA=${nA}, nB=${nB}`],
      ["Normalized W₁ / SD_p", normalizedW1 === null ? "n/a" : normalizedW1.toFixed(4), `SD_p=${pooledSd.toFixed(4)}`],
      ["Mean Shift (A - B)", meanShift.toFixed(4), "Exact step-EDF integral"],
    ],
  };
  return finiteOk({ ok: true, w1, normalizedW1, meanShift, pooledSd, tableData });
}
