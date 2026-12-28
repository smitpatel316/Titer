// Wilson Individual CIs & Newcombe Hybrid Score CI for Difference of Two Proportions (Roadmap S2-204).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function wilsonCi(x: number, n: number, z: number): [number, number] {
  const p = x / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export interface WilsonNewcombeResult {
  p1: number;
  p2: number;
  diff: number;
  wilson1: [number, number];
  wilson2: [number, number];
  newcombeCiLo: number;
  newcombeCiHi: number;
  zStat: number;
  pValue: number;
  tableData: TableData;
}

const Z_95 = 1.95996398454005;

export function computeWilsonNewcombeDiff(input: { x1: number; n1: number; x2: number; n2: number }): Result<WilsonNewcombeResult> {
  const { x1, n1, x2, n2 } = input ?? {};
  if ([x1, n1, x2, n2].some((v) => !Number.isInteger(v)) || n1 < 1 || n2 < 1 || x1 < 0 || x1 > n1 || x2 < 0 || x2 > n2) {
    return { ok: false, error: "Require n1, n2 >= 1 and 0 <= x_i <= n_i." };
  }
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const diff = p1 - p2;
  const [l1, u1] = wilsonCi(x1, n1, Z_95);
  const [l2, u2] = wilsonCi(x2, n2, Z_95);
  // Newcombe Method 10 hybrid score CI
  const newcombeCiLo = Math.max(-1, diff - Math.hypot(p1 - l1, u2 - p2));
  const newcombeCiHi = Math.min(1, diff + Math.hypot(u1 - p1, p2 - l2));
  const pPool = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  const cc = 0.5 * (1 / n1 + 1 / n2);
  const zStat = se > 0 ? Math.sign(diff) * Math.max(0, Math.abs(diff) - cc) / se : 0;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "95% Score CI / p"],
    rows: [
      ["Group 1 (p1)", p1.toFixed(4), `Wilson [${l1.toFixed(4)}, ${u1.toFixed(4)}]`],
      ["Group 2 (p2)", p2.toFixed(4), `Wilson [${l2.toFixed(4)}, ${u2.toFixed(4)}]`],
      ["Difference (p1 − p2)", diff.toFixed(4), `Newcombe [${newcombeCiLo.toFixed(4)}, ${newcombeCiHi.toFixed(4)}]`],
      ["CC Z-test", zStat.toFixed(3), `Two-sided p=${pValue.toFixed(4)}`],
    ],
  };

  return { ok: true, p1, p2, diff, wilson1: [l1, u1], wilson2: [l2, u2], newcombeCiLo, newcombeCiHi, zStat, pValue, tableData };
}
