// P-Curve Evidential Value & Right-Skewness Diagnostic (Roadmap S2-146).
import { binomialPmf, normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parsePValueList(
  text: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const tokens = text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (tokens.length === 0) {
    return { ok: false, error: "Enter at least 5 significant p-values (< 0.05)." };
  }
  const values: number[] = [];
  for (const tok of tokens) {
    const v = parseStrictFinite(tok);
    if (v === null) return { ok: false, error: `Invalid numeric p-value: "${tok}".` };
    values.push(v);
  }
  return { ok: true, values };
}

export type PCurveResult =
  | {
      ok: true;
      totalInput: number;
      kSignificant: number;
      kBelow025: number;
      binomP: number;
      fullZ: number;
      fullP: number;
      halfZ: number | null;
      halfP: number | null;
      bins: [number, number, number, number, number];
      verdict: "Evidential value" | "Insufficient / absent";
      tableData: TableData;
    }
  | { ok: false; error: string };

const clampProb = (p: number) => Math.max(1e-12, Math.min(1 - 1e-12, p));

export function computePCurveEvidential(pValues: number[]): PCurveResult {
  if (!Array.isArray(pValues) || pValues.length === 0) {
    return { ok: false, error: "Provide an array of p-values strictly in (0, 1)." };
  }
  for (let i = 0; i < pValues.length; i++) {
    const p = pValues[i];
    if (!Number.isFinite(p) || p <= 0 || p >= 1) {
      return { ok: false, error: `p-value #${i + 1} (${p}) must lie strictly in (0, 1).` };
    }
  }
  const sig = pValues.filter((p) => p < 0.05);
  const k = sig.length;
  if (k < 5) {
    return { ok: false, error: "At least 5 statistically significant p-values (p < 0.05) are required." };
  }

  const bins: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let kBelow025 = 0;
  let sumZFull = 0;
  let sumZHalf = 0;

  for (const p of sig) {
    const idx = Math.min(4, Math.floor(p / 0.01));
    bins[idx]++;
    const ppFull = clampProb(p / 0.05);
    sumZFull += normalQuantile(ppFull);
    if (p < 0.025) {
      kBelow025++;
      const ppHalf = clampProb(p / 0.025);
      sumZHalf += normalQuantile(ppHalf);
    }
  }

  let binomP = 0;
  for (let j = kBelow025; j <= k; j++) {
    binomP += binomialPmf(j, k, 0.5);
  }
  binomP = Math.max(0, Math.min(1, binomP));

  const fullZ = sumZFull / Math.sqrt(k);
  const fullP = Math.max(0, Math.min(1, normalCdf(fullZ)));
  const halfZ = kBelow025 >= 1 ? sumZHalf / Math.sqrt(kBelow025) : null;
  const halfP = halfZ !== null ? Math.max(0, Math.min(1, normalCdf(halfZ))) : null;

  const hasEvidence = (halfP !== null && halfP < 0.05) || (fullP < 0.05 && binomP < 0.05);
  const verdict: "Evidential value" | "Insufficient / absent" = hasEvidence
    ? "Evidential value"
    : "Insufficient / absent";

  return {
    ok: true,
    totalInput: pValues.length,
    kSignificant: k,
    kBelow025,
    binomP,
    fullZ,
    fullP,
    halfZ,
    halfP,
    bins,
    verdict,
    tableData: {
      columns: ["Test / Bin", "Statistic", "p-value / Share"],
      rows: [
        ["Verdict", verdict, `k = ${k} significant (p < 0.05)`],
        ["Binomial (p < 0.025)", `${kBelow025} / ${k}`, binomP < 1e-4 ? binomP.toExponential(2) : binomP.toFixed(4)],
        ["Full P-Curve (Stouffer)", `Z = ${fullZ.toFixed(2)}`, fullP < 1e-4 ? fullP.toExponential(2) : fullP.toFixed(4)],
        ["Half P-Curve (p < 0.025)", halfZ !== null ? `Z = ${halfZ.toFixed(2)}` : "—", halfP !== null ? (halfP < 1e-4 ? halfP.toExponential(2) : halfP.toFixed(4)) : "—"],
        ["0.00–0.01", String(bins[0]), `${((100 * bins[0]) / k).toFixed(1)}%`],
        ["0.01–0.02", String(bins[1]), `${((100 * bins[1]) / k).toFixed(1)}%`],
        ["0.02–0.03", String(bins[2]), `${((100 * bins[2]) / k).toFixed(1)}%`],
        ["0.03–0.04", String(bins[3]), `${((100 * bins[3]) / k).toFixed(1)}%`],
        ["0.04–0.05", String(bins[4]), `${((100 * bins[4]) / k).toFixed(1)}%`],
      ],
    },
  };
}
