// Baumgartner-Weiss-Schindler (1998) two-sample EDF rank test (Roadmap S2-298).
import type { TableData } from "../../store/types";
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

export function parseBwsGroupsText(raw: string): Result<{ x: number[]; y: number[] }> {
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

function halfFactorialRatio(j: number): number {
  let r = 1;
  for (let k = 1; k <= j; k++) r *= (k - 0.5) / k;
  return r;
}

/** Asymptotic CDF Psi(b) = P(B <= b) from Baumgartner-Weiss-Schindler (1998) Eq. (2). */
export function bwsAsymptoticCdf(b: number): number {
  if (!Number.isFinite(b) || b <= 0) return 0;
  if (b >= 30) return 1;
  const steps = 200;
  const smax = 8.0;
  const ds = smax / steps;
  let sum = 0;
  for (let j = 0; j < 30; j++) {
    const k = 4 * j + 1;
    const a = (k * k * Math.PI * Math.PI) / (8 * b);
    if (a > 700) break;
    const sign = j % 2 === 0 ? 1 : -1;
    const aj = halfFactorialRatio(j);
    const scale = Math.sqrt(a);
    let integ = 0;
    for (let i = 0; i < steps; i++) {
      const s = (i + 0.5) * ds;
      const y2 = (s * s) / a;
      integ += Math.exp(b / (8 * (y2 + 1)) - s * s);
    }
    integ *= ds / scale;
    const term = sign * aj * k * Math.exp(-a) * integ;
    sum += term;
    if (j >= 5 && Math.abs(term) < 1e-12) break;
  }
  const cdf = (Math.sqrt(2 * Math.PI) / b) * sum;
  return Math.max(0, Math.min(1, cdf));
}

export interface BaumgartnerWeissSchindlerResult {
  m: number;
  n: number;
  bX: number;
  bY: number;
  bStat: number;
  pValue: number;
  tableData: TableData;
}

export function computeBaumgartnerWeissSchindler(input: {
  x: number[];
  y: number[];
}): Result<BaumgartnerWeissSchindlerResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 4 || y.length < 4) {
    return { ok: false, error: "Each group must contain at least 4 finite observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const m = x.length;
  const n = y.length;
  const N = m + n;

  // Pooled mid-ranks (1-based)
  const pooled = [
    ...x.map((v) => ({ v, g: 0 })),
    ...y.map((v) => ({ v, g: 1 })),
  ].sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0));
  // BWS assumes continuous data: with mid-ranks, tied values (worst case:
  // two identical constant groups) inflate B and fabricate significance.
  for (let i = 1; i < N; i++) {
    if (pooled[i].v === pooled[i - 1].v) {
      return { ok: false, error: "BWS test requires continuous data without tied values; tied observations invalidate the asymptotic p-value." };
    }
  }

  const rx: number[] = [];
  const hy: number[] = [];
  let idx = 0;
  while (idx < N) {
    let end = idx + 1;
    while (end < N && pooled[end].v === pooled[idx].v) end++;
    const midRank = (idx + 1 + end) / 2;
    for (let k = idx; k < end; k++) {
      if (pooled[k].g === 0) rx.push(midRank);
      else hy.push(midRank);
    }
    idx = end;
  }
  rx.sort((a, b) => a - b);
  hy.sort((a, b) => a - b);

  let sumX = 0;
  for (let i = 1; i <= m; i++) {
    const diff = rx[i - 1] - (N / m) * i;
    const denom = (i / (m + 1)) * (1 - i / (m + 1)) * ((n * N) / m);
    sumX += (diff * diff) / denom;
  }
  const bX = sumX / m;

  let sumY = 0;
  for (let j = 1; j <= n; j++) {
    const diff = hy[j - 1] - (N / n) * j;
    const denom = (j / (n + 1)) * (1 - j / (n + 1)) * ((m * N) / n);
    sumY += (diff * diff) / denom;
  }
  const bY = sumY / n;
  const bStat = (bX + bY) / 2;
  const pValue = Math.max(0, Math.min(1, 1 - bwsAsymptoticCdf(bStat)));

  const tableData: TableData = {
    columns: ["BWS Rank Test Metric", "Value", "Note"],
    rows: [
      ["Group Sizes (m / n)", `${m} / ${n}`, `N = ${N}`],
      ["Component B_X / B_Y", `${bX.toFixed(4)} / ${bY.toFixed(4)}`, "Weighted EDF rank variance"],
      ["BWS Statistic (B)", bStat.toFixed(4), "Asymptotic BWS (1998)"],
      ["Asymptotic p-value", pValue < 1e-6 ? "< 0.000001" : pValue.toFixed(6), pValue < 0.05 ? "Reject H₀ (α=0.05)" : "Retain H₀"],
    ],
  };

  return finiteOk({ ok: true, m, n, bX, bY, bStat, pValue, tableData });
}
