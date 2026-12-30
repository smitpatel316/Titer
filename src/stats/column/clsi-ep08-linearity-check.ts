// Polynomial linearity deviation check (Roadmap S2-356).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface XyPair { x: number; y: number; }
export function parseEp08PairsText(raw: string): Result<{ pairs: XyPair[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Enter at least 4 x y pairs." };
  const pairs: XyPair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1}: expected x y.` };
    const x = Number(parts[0]), y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: `Row ${i + 1}: values must be finite.` };
    pairs.push({ x, y });
  }
  return { ok: true, pairs };
}
function solve3(A: number[][], b: number[]): number[] | null {
  const m = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    if (Math.abs(m[p][i]) < 1e-12) return null;
    if (p !== i) [m[i], m[p]] = [m[p], m[i]];
    const piv = m[i][i]; for (let c = i; c < 4; c++) m[i][c] /= piv;
    for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; }
  }
  return [m[0][3], m[1][3], m[2][3]];
}
export function computeClsiEp08LinearityCheck(input: { pairs: XyPair[]; limitPct?: number }): Result<{
  slope: number; intercept: number; maxRelDevPct: number; verdict: "Pass" | "Non-Linear (Fail)"; tableData: TableData;
}> {
  const pairs = input?.pairs; const limitPct = input?.limitPct ?? 5;
  if (!Array.isArray(pairs) || pairs.length < 4 || pairs.some((pt) => !pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y))) {
    return { ok: false, error: "Provide at least 4 finite x y pairs." };
  }
  if (!Number.isFinite(limitPct) || limitPct <= 0) return { ok: false, error: "Nonlinearity limit (%) must be > 0." };
  const n = pairs.length;
  const mx = pairs.reduce((s, p) => s + p.x, 0) / n;
  const my = pairs.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0; for (const p of pairs) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); }
  if (sxx <= 0) return { ok: false, error: "X values must vary." };
  const slope = sxy / sxx; const intercept = my - slope * mx;
  // Fit quadratic in centered u = x - mx for stability.
  let su2 = 0, su3 = 0, su4 = 0, sy = 0, suy = 0, su2y = 0;
  for (const p of pairs) {
    const u = p.x - mx, u2 = u * u;
    su2 += u2; su3 += u2 * u; su4 += u2 * u2;
    sy += p.y; suy += u * p.y; su2y += u2 * p.y;
  }
  const coef = solve3([[n, 0, su2], [0, su2, su3], [su2, su3, su4]], [sy, suy, su2y]);
  if (!coef) return { ok: false, error: "Design matrix is singular (need >=3 distinct x levels)." };
  let maxRelDevPct = 0;
  for (const p of pairs) {
    const u = p.x - mx;
    const yLin = intercept + slope * p.x;
    const yQuad = coef[0] + coef[1] * u + coef[2] * u * u;
    const rel = (Math.abs(yQuad - yLin) / Math.max(Math.abs(yLin), 1e-9)) * 100;
    if (rel > maxRelDevPct) maxRelDevPct = rel;
  }
  const verdict = maxRelDevPct <= limitPct ? "Pass" : "Non-Linear (Fail)";
  const tableData: TableData = {
    columns: ["EP08 Linearity Check", "Value", "Notes"],
    rows: [
      ["Linear Slope / Intercept", `${slope.toFixed(4)} / ${intercept.toFixed(4)}`, `n=${n}`],
      ["Max Relative Deviation", `${maxRelDevPct.toFixed(2)}%`, `Limit=${limitPct}%`],
      ["Verdict", verdict, "Quadratic vs linear OLS"],
    ],
  };
  return finiteOk({ ok: true, slope, intercept, maxRelDevPct, verdict, tableData });
}
