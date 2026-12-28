// qPCR Efficiency from Standard-Curve Slope (Roadmap D4-71).
// Efficiency E = 10^(-1/slope) - 1 (slope -3.3219 = 100%, exact
// doubling). From standards: OLS of Ct on log10(quantity) gives the
// slope, intercept, R^2 and efficiency; 90-110% (slope -3.58..-3.10)
// is the usual acceptance band. Also the fold change per cycle
// (1 + E) and cycles for a 10-fold dilution at that efficiency.
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseStandardsText(
  text: string,
): { ok: true; points: Array<{ log10Qty: number; ct: number }> } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const points: Array<{ log10Qty: number; ct: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) return { ok: false, error: `Row ${i + 1} must have exactly two numbers (log10 quantity, Ct).` };
    const log10Qty = parseStrictFinite(parts[0]);
    const ct = parseStrictFinite(parts[1]);
    if (log10Qty === null || ct === null) return { ok: false, error: `Row ${i + 1} contains non-finite numbers.` };
    points.push({ log10Qty, ct });
  }
  if (points.length === 0) return { ok: false, error: "No valid standard rows found." };
  return { ok: true, points };
}

export type QpcrEfficiencyResult =
  | {
      ok: true; slope: number; intercept: number | null; rSquared: number | null;
      efficiencyPct: number; foldPerCycle: number; cyclesPer10Fold: number;
      withinBand: boolean; tableData: TableData;
    }
  | { ok: false; error: string };

function fromSlope(slope: number, intercept: number | null, rSquared: number | null): QpcrEfficiencyResult {
  if (!Number.isFinite(slope) || slope >= 0)
    return { ok: false, error: "Standard-curve slope must be finite and negative (Ct falls as quantity rises)." };
  const foldPerCycle = 10 ** (-1 / slope);
  if (!Number.isFinite(foldPerCycle))
    return { ok: false, error: "Slope is too close to zero; efficiency overflowed the finite range." };
  const efficiencyPct = (foldPerCycle - 1) * 100;
  return {
    ok: true, slope, intercept, rSquared, efficiencyPct, foldPerCycle,
    cyclesPer10Fold: -slope,
    withinBand: efficiencyPct >= 90 && efficiencyPct <= 110,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Slope", slope.toFixed(4), "Ct per log10 quantity; -3.3219 = 100%"],
        ...(intercept !== null ? [["Intercept", intercept.toFixed(3), "Ct at quantity = 1"] as string[]] : []),
        ...(rSquared !== null ? [["R^2", rSquared.toFixed(4), "standard-curve fit"] as string[]] : []),
        ["Efficiency", `${efficiencyPct.toFixed(1)}%`, "10^(-1/slope) - 1; 90-110% is the usual band"],
        ["Fold change per cycle", foldPerCycle.toFixed(4), "1 + E"],
        ["Cycles per 10-fold dilution", (-slope).toFixed(3), ""],
      ],
    },
  };
}

export function computeQpcrEfficiency(input:
  | { slope: number }
  | { standards: Array<{ log10Qty: number; ct: number }> }): QpcrEfficiencyResult {
  if ("slope" in input) return fromSlope(input.slope, null, null);
  const pts = input.standards;
  if (!Array.isArray(pts) || pts.length < 3)
    return { ok: false, error: "At least 3 standard points are required." };
  for (let i = 0; i < pts.length; i++)
    if (!Number.isFinite(pts[i].log10Qty) || !Number.isFinite(pts[i].ct))
      return { ok: false, error: `Standard ${i + 1} is not finite.` };
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.log10Qty, 0) / n;
  const my = pts.reduce((s, p) => s + p.ct, 0) / n;
  let sxx = 0; let sxy = 0; let syy = 0;
  for (const p of pts) {
    sxx += (p.log10Qty - mx) ** 2;
    sxy += (p.log10Qty - mx) * (p.ct - my);
    syy += (p.ct - my) ** 2;
  }
  if (!(sxx > 0)) return { ok: false, error: "Standard quantities must span more than one dilution." };
  if (!(syy > 0)) return { ok: false, error: "Standard Ct values do not vary." };
  const slope = sxy / sxx;
  return fromSlope(slope, my - slope * mx, (sxy ** 2) / (sxx * syy));
}
