// CLSI C28-A3 / Harris-Boyd (1990) reference-interval partitioning test (Roadmap S2-312).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function parseList(line: string, label: string): Result<{ values: number[] }> {
  const tokens = line.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length < 5) {
    return { ok: false, error: `${label}: enter at least 5 finite numbers.` };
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

export function parseHarrisBoydGroupsText(raw: string): Result<{ x: number[]; y: number[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length !== 2) {
    return { ok: false, error: "Enter exactly 2 lines (line 1 = Subgroup 1, line 2 = Subgroup 2)." };
  }
  const rx = parseList(lines[0], "Subgroup 1");
  if (!rx.ok) return rx;
  const ry = parseList(lines[1], "Subgroup 2");
  if (!ry.ok) return ry;
  return finiteOk({ ok: true, x: rx.values, y: ry.values });
}

export interface HarrisBoydResult {
  n1: number;
  n2: number;
  zStat: number;
  zStar: number;
  zStarStrong: number;
  sdRatio: number | null; // null = infinite (one subgroup constant, the other not)
  recommendPartition: boolean;
  tableData: TableData;
}

export function computeClsiC28PartitionHarris(input: {
  x: number[];
  y: number[];
}): Result<HarrisBoydResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 5 || y.length < 5) {
    return { ok: false, error: "Each subgroup must contain at least 5 finite observations." };
  }
  if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  const n1 = x.length;
  const n2 = y.length;
  // Sweep196 (CodeRabbit): z and SD ratio are scale-invariant; normalize
  // both groups by a common magnitude before squaring, and detect
  // constant subgroups from the observations (rounding noise otherwise
  // gives them a tiny nonzero variance and a fabricated huge z).
  const scale = [...x, ...y].reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const stats = (g: number[]) => {
    const scaled = scale > 0 ? g.map((v) => v / scale) : g;
    if (g.every((v) => v === g[0])) return { mean: scaled[0], variance: 0 };
    const mean = scaled.reduce((s, v) => s + v, 0) / g.length;
    const variance = scaled.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (g.length - 1);
    return { mean, variance };
  };
  const { mean: m1, variance: v1 } = stats(x);
  const { mean: m2, variance: v2 } = stats(y);
  const s1 = Math.sqrt(v1);
  const s2 = Math.sqrt(v2);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  if (se === 0) { // scale-invariant z: no absolute pivot
    return { ok: false, error: "Both subgroups have zero variance; Harris-Boyd z is undefined." };
  }
  const zStat = Math.abs(m1 - m2) / se;
  const zStar = 3 * Math.sqrt((n1 + n2) / 240);
  const zStarStrong = 5 * Math.sqrt((n1 + n2) / 240);
  const minS = Math.min(s1, s2);
  const maxS = Math.max(s1, s2);
  // Sweep195: Infinity here made finiteOk reject a valid PARTITION result.
  const sdRatio = minS > 0 ? maxS / minS : null;
  const recommendPartition = zStat > zStar || sdRatio === null || sdRatio > 1.5;

  const tableData: TableData = {
    columns: ["CLSI C28 Harris-Boyd", "Value", "Decision"],
    rows: [
      ["Subgroup Sizes (n₁ / n₂)", `${n1} / ${n2}`, `N = ${n1 + n2}`],
      ["Harris-Boyd z / z*", `${zStat.toFixed(3)} / ${zStar.toFixed(3)}`, `z*(5) = ${zStarStrong.toFixed(3)}`],
      ["SD Ratio (max / min)", sdRatio !== null ? sdRatio.toFixed(3) : "∞", "Threshold = 1.50"],
      ["Recommendation", recommendPartition ? "PARTITION" : "COMBINE", recommendPartition ? "Separate intervals" : "Single interval"],
    ],
  };

  return finiteOk({ ok: true, n1, n2, zStat, zStar, zStarStrong, sdRatio, recommendPartition, tableData });
}
