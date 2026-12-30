// Gaussian Bhattacharyya distance & Bayes error bound (Roadmap S2-342).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseGroup(raw: string, label: string): Result<{ values: number[] }> {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 3) {
    return { ok: false, error: `${label}: enter at least 3 finite values.` };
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

export function parseBhattacharyyaText(raw: string): Result<{ groupA: number[]; groupB: number[] }> {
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

export interface BhattacharyyaResult {
  distance: number;
  coefficient: number;
  bayesErrorBound: number;
  meanA: number;
  meanB: number;
  tableData: TableData;
}

export function computeBhattacharyyaDistance(input: {
  groupA: number[];
  groupB: number[];
}): Result<BhattacharyyaResult> {
  const { groupA, groupB } = input ?? {};
  if (
    !Array.isArray(groupA) || !Array.isArray(groupB) ||
    groupA.length < 3 || groupB.length < 3 ||
    groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))
  ) {
    return { ok: false, error: "Provide at least 3 finite values in each group." };
  }
  const stats = (arr: number[]) => {
    const m = arr.reduce((s, v) => s + v, 0) / arr.length;
    const v = arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1);
    return { m, v };
  };
  const a = stats(groupA);
  const b = stats(groupB);
  if (!Number.isFinite(a.v) || !Number.isFinite(b.v) || a.v <= 0 || b.v <= 0) {
    return { ok: false, error: "Both groups must have strictly positive variance." };
  }
  const meanTerm = 0.25 * Math.pow(a.m - b.m, 2) / (a.v + b.v);
  const varTerm = 0.5 * Math.log((a.v + b.v) / (2 * Math.sqrt(a.v * b.v))); // sweep196: was 0.5*ln(0.5*(vA/vB+vB/vA+2)), giving D=0.347 for identical distributions
  const distance = meanTerm + varTerm;
  const coefficient = Math.exp(-distance);
  const bayesErrorBound = 0.5 * coefficient;

  const tableData: TableData = {
    columns: ["Bhattacharyya Metric", "Value", "Notes"],
    rows: [
      ["Mean A / Mean B", `${a.m.toFixed(3)} / ${b.m.toFixed(3)}`, `VarA=${a.v.toFixed(3)}, VarB=${b.v.toFixed(3)}`],
      ["Distance (D_B)", distance.toFixed(4), "Gaussian closed form"],
      ["BC / Bayes Bound", `${coefficient.toFixed(4)} / ${bayesErrorBound.toFixed(4)}`, "Lower BC = better separation"],
    ],
  };
  return finiteOk({ ok: true, distance, coefficient, bayesErrorBound, meanA: a.m, meanB: b.m, tableData });
}
