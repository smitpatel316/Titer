// Theil-Sen robust slope: median pairwise slope, median intercept,
// Kendall tau sign summary (Roadmap S2-245).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseXyText(raw: string): Result<{ points: { x: number; y: number }[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^x\s*[,;\t ]\s*y$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be two finite numbers (x, y).` };
    points.push({ x: Number(parts[0]), y: Number(parts[1]) });
  }
  if (points.length < 3) return { ok: false, error: "Provide at least 3 points." };
  return { ok: true, points };
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
export interface TheilSenResult { n: number; slope: number; intercept: number; tau: number; tableData: TableData }
export function computeTheilSen(input: { points: { x: number; y: number }[] }): Result<TheilSenResult> {
  const pts = input?.points;
  if (!Array.isArray(pts) || pts.length < 3) return { ok: false, error: "Provide at least 3 points." };
  if (pts.length > 400) return { ok: false, error: "At most 400 points are supported (pairwise slopes)." };
  if (pts.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.y)))
    return { ok: false, error: "All x and y values must be finite." };
  const slopes: number[] = []; let conc = 0, disc = 0;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const dx = pts[j].x - pts[i].x, dy = pts[j].y - pts[i].y;
    if (dx === 0) continue;
    slopes.push(dy / dx);
    if (dy !== 0) { if ((dx > 0) === (dy > 0)) conc++; else disc++; }
  }
  if (!slopes.length) return { ok: false, error: "x values must vary." };
  const slope = median(slopes);
  const intercept = median(pts.map((p) => p.y - slope * p.x));
  const tau = conc + disc > 0 ? (conc - disc) / (conc + disc) : 0;
  if (![slope, intercept, tau].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  return { ok: true, n: pts.length, slope, intercept, tau, tableData: {
    columns: ["Theil-Sen slope", "Value"],
    rows: [["Points", String(pts.length)],
      ["Slope", slope.toPrecision(5)], ["Intercept", intercept.toPrecision(5)],
      ["Kendall tau (untied pairs)", tau.toPrecision(4)],
      ["Note", "Median of pairwise slopes; robust to y outliers"]],
  } };
}
