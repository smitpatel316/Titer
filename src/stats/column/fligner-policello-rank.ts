// Fligner-Policello nonparametric two-sample test without equal-shape assumption (Roadmap S2-295).
import type { TableData } from "../../store/types";
import { regularizedIncompleteGammaQ } from "../distributions";
import { normalCdf } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseList(line: string, label: string): Result<{ values: number[] }> {
  const tokens = line.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 4) {
    return { ok: false, error: `${label}: enter at least 4 finite numbers.` };
  }
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) {
      return { ok: false, error: `${label}: invalid number "${tokens[i]}".` };
    }
    values.push(n);
  }
  return finiteOk({ ok: true, values });
}

export function parseFpGroupsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines (line 1 = Group X, line 2 = Group Y)." };
  }
  const rx = parseList(lines[0], "Group X");
  if (!rx.ok) return rx;
  const ry = parseList(lines[1], "Group Y");
  if (!ry.ok) return ry;
  return finiteOk({ ok: true, x: rx.values, y: ry.values });
}

export interface FlignerPolicelloResult {
  m: number;
  n: number;
  uFp: number;
  pValue: number;
  stochasticSuperiority: number; // P(X > Y) + 0.5 P(X = Y)
  tableData: TableData;
}

export function computeFlignerPolicelloRank(input: {
  x: number[];
  y: number[];
}): Result<FlignerPolicelloResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 4 || y.length < 4) {
    return { ok: false, error: "Each group must contain at least 4 finite observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const m = x.length;
  const n = y.length;
  const P = x.map((xi) => {
    let s = 0;
    for (let j = 0; j < n; j++) {
      if (y[j] < xi) s += 1;
      else if (y[j] === xi) s += 0.5;
    }
    return s;
  });
  const Q = y.map((yj) => {
    let s = 0;
    for (let i = 0; i < m; i++) {
      if (x[i] < yj) s += 1;
      else if (x[i] === yj) s += 0.5;
    }
    return s;
  });
  const sumP = P.reduce((a, b) => a + b, 0);
  const sumQ = Q.reduce((a, b) => a + b, 0);
  const pBar = sumP / m;
  const qBar = sumQ / n;
  const v1 = P.reduce((s, v) => s + (v - pBar) * (v - pBar), 0);
  const v2 = Q.reduce((s, v) => s + (v - qBar) * (v - qBar), 0);
  const denom = 2 * Math.sqrt(Math.max(0, v1 + v2 + pBar * qBar));
  if (denom <= 1e-12) {
    return { ok: false, error: "Fligner-Policello denominator is zero (degenerate placements)." };
  }
  const uFp = (sumP - sumQ) / denom;
  // Upper-tail form: 2*(1-Phi(|u|)) cancels to exact 0 for |u| >~ 8.3.
  const pValue = Math.min(1, regularizedIncompleteGammaQ(0.5, (uFp * uFp) / 2));
  const stochasticSuperiority = sumP / (m * n);

  const tableData: TableData = {
    columns: ["Fligner-Policello Metric", "Value", "Note"],
    rows: [
      ["Group Sizes (m / n)", `${m} / ${n}`, "Shape-free null"],
      ["U_FP Statistic", uFp.toFixed(4), `P(X>Y) = ${stochasticSuperiority.toFixed(3)}`],
      ["Two-sided p-value", pValue < 0.00001 ? "<0.00001" : pValue.toFixed(5), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, m, n, uFp, pValue, stochasticSuperiority, tableData });
}
