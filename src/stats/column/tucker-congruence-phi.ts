// Tucker's Factor Congruence Coefficient (phi) with overflow-safe scaling (Roadmap S2-509).
// Reference: Tucker (1951); Lorenzo-Seva & ten Berge (2006), Methodology 2(2):57-64.
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export interface TuckerCongruenceInput {
  x: number[];
  y: number[];
}

export interface TuckerCongruenceResult {
  n: number;
  phi: number;
  absPhi: number;
  pearsonR: number | null;
  angleDeg: number;
  band: string;
  tableData: TableData;
}

export type TuckerCongruenceOutput =
  | ({ ok: true } & TuckerCongruenceResult)
  | { ok: false; error: string };

export function parseTuckerPairsText(text: string): { ok: true; x: number[]; y: number[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 2000) return { ok: false, error: "Provide 2-2000 loading pairs (one 'x, y' pair per line)." };
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;\t]+/).filter(Boolean);
    if (parts.length !== 2) return { ok: false, error: `Line ${i + 1} must contain exactly 2 finite numbers.` };
    const a = /^[+-]?0[xXbBoO]/.test(parts[0]) ? NaN : Number(parts[0]);
    const b = /^[+-]?0[xXbBoO]/.test(parts[1]) ? NaN : Number(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, error: `Line ${i + 1} has a non-finite number.` };
    x.push(a);
    y.push(b);
  }
  return { ok: true, x, y };
}

export function computeTuckerCongruence(input: TuckerCongruenceInput): TuckerCongruenceOutput {
  const { x, y } = input;
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.length < 2 || x.length > 2000) {
    return { ok: false, error: "x and y must be equal-length arrays with 2-2000 factor loadings." };
  }
  const n = x.length;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
      return { ok: false, error: "All loadings in x and y must be finite numbers." };
    }
    const ax = Math.abs(x[i]);
    const ay = Math.abs(y[i]);
    if (ax > maxX) maxX = ax;
    if (ay > maxY) maxY = ay;
  }
  if (maxX === 0 || maxY === 0) {
    return { ok: false, error: "Both factor loading vectors must be non-zero." };
  }

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const sx = x[i] / maxX;
    const sy = y[i] / maxY;
    sxx += sx * sx;
    syy += sy * sy;
    sxy += sx * sy;
  }
  const rawPhi = sxy / Math.sqrt(sxx * syy);
  const phi = Math.max(-1, Math.min(1, rawPhi));
  const absPhi = Math.abs(phi);
  const angleDeg = (Math.acos(Math.max(-1, Math.min(1, phi))) * 180) / Math.PI;

  // Overflow-safe Pearson r on loadings
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < n; i++) {
    meanX += x[i] / maxX;
    meanY += y[i] / maxY;
  }
  meanX /= n;
  meanY /= n;
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] / maxX - meanX;
    const dy = y[i] / maxY - meanY;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }
  const pearsonR = cxx > 0 && cyy > 0 ? Math.max(-1, Math.min(1, cxy / Math.sqrt(cxx * cyy))) : null;

  const band = absPhi >= 0.95
    ? "Equal factors (|phi| >= 0.95; Lorenzo-Seva & ten Berge 2006)"
    : absPhi >= 0.85
      ? "Fair similarity (0.85 <= |phi| < 0.95)"
      : "Dissimilar factors (|phi| < 0.85)";

  return finiteOk({
    ok: true,
    n,
    phi,
    absPhi,
    pearsonR,
    angleDeg,
    band,
    tableData: {
      columns: ["Tucker Factor Congruence Metric", "Value", "Notes"],
      rows: [
        ["Items / variables (n)", String(n), "Matched factor loadings across two groups/solutions"],
        ["Tucker congruence (phi)", phi.toFixed(6), phi < 0 ? "Opposite sign (reflected factor)" : "Positive alignment"],
        ["Absolute congruence (|phi|)", absPhi.toFixed(6), band],
        ["Angle between vectors (deg)", angleDeg.toFixed(3), "arccos(phi) in degrees"],
        ["Pearson r (mean-centered)", pearsonR === null ? "NA (constant vector)" : pearsonR.toFixed(6), "Unlike phi, r is invariant to additive shifts"],
      ],
    },
  });
}
