// Székely–Rizzo 1D two-sample energy distance (Roadmap S2-349).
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

export function parseEnergyDistanceText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 2) return { ok: false, error: "Enter exactly 2 lines: Group A on line 1, Group B on line 2." };
  const a = parseGroup(lines[0], "Group A"); if (!a.ok) return a;
  const b = parseGroup(lines[1], "Group B"); if (!b.ok) return b;
  return { ok: true, groupA: a.values, groupB: b.values };
}

export function computeEnergyDistanceTwoSample(input: { groupA: number[]; groupB: number[] }): Result<{
  energyDistance: number; eStatistic: number; normalizedE: number; tableData: TableData;
}> {
  const { groupA, groupB } = input ?? {};
  if (!Array.isArray(groupA) || !Array.isArray(groupB) || groupA.length < 3 || groupB.length < 3 || groupA.length > 200 || groupB.length > 200 || groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "Provide 3..200 finite observations per group." };
  }
  const nA = groupA.length, nB = groupB.length;
  // Scale first so pairwise differences cannot overflow; the normalized
  // index is scale-invariant and the distances are scaled back below.
  const scale = Math.max(
    groupA.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
    groupB.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
  ) || 1;
  const aS = groupA.map((v) => v / scale), bS = groupB.map((v) => v / scale);
  let cross = 0, withinA = 0, withinB = 0;
  for (let i = 0; i < nA; i++) for (let j = 0; j < nB; j++) cross += Math.abs(aS[i] - bS[j]);
  for (let i = 0; i < nA; i++) for (let j = 0; j < nA; j++) withinA += Math.abs(aS[i] - aS[j]);
  for (let i = 0; i < nB; i++) for (let j = 0; j < nB; j++) withinB += Math.abs(bS[i] - bS[j]);
  const mAB = cross / (nA * nB);
  const mAA = withinA / (nA * nA);
  const mBB = withinB / (nB * nB);
  const energyScaled = Math.max(0, 2 * mAB - mAA - mBB);
  const energyDistance = energyScaled * scale;
  const eStatistic = ((nA * nB) / (nA + nB)) * energyDistance;
  const normalizedE = mAB > 0 ? Math.min(1, energyScaled / (2 * mAB)) : 0;
  const tableData: TableData = {
    columns: ["Energy Distance Metric", "Value", "Notes"],
    rows: [
      ["Energy Distance (E)", energyDistance.toFixed(4), `nA=${nA}, nB=${nB}`],
      ["Scaled Statistic (T)", eStatistic.toFixed(4), "(nA·nB)/(nA+nB)·E"],
      ["Normalized E-index", normalizedE.toFixed(4), "Range [0, 1]"],
    ],
  };
  return finiteOk({ ok: true, energyDistance, eStatistic, normalizedE, tableData });
}
