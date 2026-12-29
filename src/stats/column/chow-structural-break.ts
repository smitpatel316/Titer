// Chow test for a structural break in a simple linear regression
// between two regimes: pooled vs separate residual sums of squares,
// F reference with k = 2 parameters (Roadmap S2-239).
import type { TableData } from "../../store/types";
import { centralFCdf } from "../distributions";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface ChowPoint { x: number; y: number; regime: 0 | 1 }

export function parseChowText(raw: string): Result<{ points: ChowPoint[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points: ChowPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t\s]+/).filter(Boolean);
    if (parts.length !== 3) return { ok: false, error: `Row ${i + 1} must be: x, y, regime (0/1).` };
    if (parts.some((t) => /^[+-]?(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t)))) {
      if (i === 0 && parts.every((t) => /^[a-z]/i.test(t) && !/^(nan|inf(inity)?)$/i.test(t))) continue;
      return { ok: false, error: `Row ${i + 1} contains an invalid value.` };
    }
    if (parts[2] !== "0" && parts[2] !== "1") return { ok: false, error: `Row ${i + 1}: regime must be 0 or 1.` };
    points.push({ x: Number(parts[0]), y: Number(parts[1]), regime: parts[2] === "1" ? 1 : 0 });
  }
  if (points.length < 10) return { ok: false, error: "Provide at least 10 points across both regimes." };
  return { ok: true, points };
}

function rss(points: ChowPoint[]): number | null {
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  const sxx = points.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  if (!(sxx > 0)) return null;
  const slope = points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  // Centred residuals: forming the intercept and subtracting slope * x
  // catastrophically cancels for large-offset x (e.g. timestamps).
  return points.reduce((a, p) => a + ((p.y - my) - slope * (p.x - mx)) ** 2, 0);
}

export interface ChowResult {
  n: number; n0: number; n1: number;
  f: number; p: number;
  tableData: TableData;
}

export function computeChowBreak(input: { points: ChowPoint[] }): Result<ChowResult> {
  const points = input?.points;
  if (!Array.isArray(points) || points.length < 10) return { ok: false, error: "Provide at least 10 points." };
  if (points.length > 50000) return { ok: false, error: "At most 50000 points are supported." };
  if (points.some((pt) => !Number.isFinite(pt?.x) || !Number.isFinite(pt?.y) || (pt.regime !== 0 && pt.regime !== 1))) {
    return { ok: false, error: "Points need finite x/y and regime 0 or 1." };
  }
  const g0 = points.filter((pt) => pt.regime === 0);
  const g1 = points.filter((pt) => pt.regime === 1);
  if (g0.length < 4 || g1.length < 4) return { ok: false, error: "Each regime needs at least 4 points." };
  // F is invariant under affine x and y rescaling; normalize both axes
  // (midpoint-centred) so 1e200 / 1e-200-scale y cannot overflow RSS.
  const mid = (vals: number[]) => Math.min(...vals) / 2 + Math.max(...vals) / 2;
  const x0 = mid(points.map((pt) => pt.x));
  const y0 = mid(points.map((pt) => pt.y));
  const sx = Math.max(...points.map((pt) => Math.abs(pt.x - x0)));
  const sy = Math.max(...points.map((pt) => Math.abs(pt.y - y0)));
  if (!(sx > 0)) return { ok: false, error: "x must vary within each regime." };
  if (!(sy > 0)) return { ok: false, error: "Separate fits are perfect; Chow F is undefined." };
  const scaledPts = points.map((pt) => ({ x: (pt.x - x0) / sx, y: (pt.y - y0) / sy, regime: pt.regime }));
  const pooled = rss(scaledPts);
  const r0 = rss(scaledPts.filter((pt) => pt.regime === 0));
  const r1 = rss(scaledPts.filter((pt) => pt.regime === 1));
  if (pooled === null || r0 === null || r1 === null) return { ok: false, error: "x must vary within each regime." };
  const k = 2;
  const n = points.length;
  const denom = (r0 + r1) / (n - 2 * k);
  if (!(denom > 0)) return { ok: false, error: "Separate fits are perfect; Chow F is undefined." };
  const f = Math.max(0, (pooled - r0 - r1) / k) / denom;
  const p = 1 - centralFCdf(f, k, n - 2 * k);
  if (![f, p].every(Number.isFinite)) return { ok: false, error: "Result is not finite; check input magnitudes." };
  const tableData: TableData = {
    columns: ["Chow structural-break test", "Value"],
    rows: [
      ["Points (regime 0 / 1)", `${n} (${g0.length} / ${g1.length})`],
      ["Chow F (df " + k + ", " + (n - 2 * k) + ")", `${f.toPrecision(5)}, p=${p.toPrecision(3)}`],
      ["RSS pooled / separate" + (Number.isFinite(pooled * sy * sy) ? "" : " (y-scaled)"),
        Number.isFinite(pooled * sy * sy)
          ? `${(pooled * sy * sy).toPrecision(5)} / ${((r0 + r1) * sy * sy).toPrecision(5)}`
          : `${pooled.toPrecision(5)} / ${(r0 + r1).toPrecision(5)}`],
    ],
  };
  return { ok: true, n, n0: g0.length, n1: g1.length, f, p, tableData };
}
