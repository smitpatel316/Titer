// Differential Scanning Fluorimetry (DSF) Thermal Shift & van 't Hoff (Roadmap D4-82).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type DsfPoint = { tempC: number; fluorescence: number };

export function parseDsfCurveText(
  text: string,
): { ok: true; points: DsfPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const points: DsfPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t]/).map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: temp(°C), fluorescence.` };
    }
    // Header only when BOTH columns are labels (sweep 186: the
    // anisotropy/ISR fix from sweep 184 was not applied here, so a
    // corrupt first row "bad, 0.1" was silently dropped).
    if (
      i === 0 &&
      parts.every(
        (part) =>
          !/^-?\d/.test(part) && /[a-zA-Z]/.test(part) && !/^(nan|inf)/i.test(part),
      )
    ) {
      continue;
    }
    const tempC = parseStrictFinite(parts[0]);
    const fluorescence = parseStrictFinite(parts[1]);
    if (tempC === null || fluorescence === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    points.push({ tempC, fluorescence });
  }
  if (points.length < 6) return { ok: false, error: "Enter at least 6 DSF melting curve points." };
  return { ok: true, points };
}

export type DsfMeltResult =
  | {
      ok: true;
      tmBoltzmannC: number;
      tmDerivativeC: number;
      slopeK: number;
      fMin: number;
      fMax: number;
      r2: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDsfMeltTm(input: { points: DsfPoint[] }): DsfMeltResult {
  const { points } = input;
  if (!Array.isArray(points) || points.length < 6) {
    return { ok: false, error: "At least 6 (tempC, fluorescence) points are required." };
  }
  if (points.some((p) => !Number.isFinite(p.tempC) || !Number.isFinite(p.fluorescence))) {
    return { ok: false, error: "All DSF points must be finite numbers." };
  }
  const sorted = [...points].sort((a, b) => a.tempC - b.tempC);
  const tMin = sorted[0].tempC;
  const tMax = sorted[sorted.length - 1].tempC;
  if (!(tMax > tMin)) return { ok: false, error: "Temperatures must span a non-zero range." };

  const fMean = sorted.reduce((s, p) => s + p.fluorescence, 0) / sorted.length;
  const sst = sorted.reduce((s, p) => s + (p.fluorescence - fMean) ** 2, 0);
  if (!(sst > 0)) return { ok: false, error: "Fluorescence signal must not be constant." };

  // Closed-form OLS for (Fmin, amplitude) given (Tm, k)
  function evalFit(tm: number, k: number) {
    const n = sorted.length;
    let sumS = 0;
    let sumSS = 0;
    let sumF = 0;
    let sumSF = 0;
    for (const p of sorted) {
      const arg = Math.max(-60, Math.min(60, (tm - p.tempC) / k));
      const s = 1 / (1 + Math.exp(arg));
      sumS += s;
      sumSS += s * s;
      sumF += p.fluorescence;
      sumSF += s * p.fluorescence;
    }
    const det = n * sumSS - sumS * sumS;
    if (!(det > 1e-12)) return { sse: Infinity, fMin: fMean, fMax: fMean };
    const amp = (n * sumSF - sumS * sumF) / det;
    const fMin = (sumF - amp * sumS) / n;
    let sse = 0;
    for (const p of sorted) {
      const arg = Math.max(-60, Math.min(60, (tm - p.tempC) / k));
      const pred = fMin + amp / (1 + Math.exp(arg));
      const d = p.fluorescence - pred;
      sse += d * d;
    }
    return { sse, fMin, fMax: fMin + amp };
  }

  let bestTm = (tMin + tMax) / 2;
  let bestK = 2.0;
  let best = evalFit(bestTm, bestK);

  for (let i = 1; i < 36; i++) {
    const tm = tMin + ((tMax - tMin) * i) / 36;
    for (const k of [0.5, 0.8, 1.2, 1.6, 2.0, 2.5, 3.5, 5.0]) {
      const cand = evalFit(tm, k);
      if (cand.sse < best.sse) {
        best = cand;
        bestTm = tm;
        bestK = k;
      }
    }
  }

  let dt = (tMax - tMin) / 36;
  let dk = 0.8;
  for (let round = 0; round < 18; round++) {
    for (const sTm of [-1, 0, 1]) {
      for (const sK of [-1, 0, 1]) {
        const tm = Math.max(tMin, Math.min(tMax, bestTm + sTm * dt));
        const k = Math.max(0.2, Math.min(12, bestK + sK * dk));
        const cand = evalFit(tm, k);
        if (cand.sse < best.sse) {
          best = cand;
          bestTm = tm;
          bestK = k;
        }
      }
    }
    dt *= 0.65;
    dk *= 0.65;
  }

  // Derivative peak in the direction of the fitted transition: a
  // decreasing (quenching) curve peaks at the most negative slope.
  const decreasing = best.fMax < best.fMin;
  let maxDeriv = -Infinity;
  let tmDerivativeC = bestTm;
  for (let i = 1; i < sorted.length; i++) {
    const dT = sorted[i].tempC - sorted[i - 1].tempC;
    if (dT > 0) {
      const raw = (sorted[i].fluorescence - sorted[i - 1].fluorescence) / dT;
      const deriv = decreasing ? -raw : raw;
      if (deriv > maxDeriv) {
        maxDeriv = deriv;
        tmDerivativeC = (sorted[i].tempC + sorted[i - 1].tempC) / 2;
      }
    }
  }

  const r2 = Math.max(0, 1 - best.sse / sst);
  return {
    ok: true,
    tmBoltzmannC: bestTm,
    tmDerivativeC,
    slopeK: bestK,
    fMin: best.fMin,
    fMax: best.fMax,
    r2,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Boltzmann Tm", bestTm.toFixed(2), "°C"],
        ["Derivative-Peak Tm", tmDerivativeC.toFixed(2), "°C"],
        ["Slope Factor (k)", bestK.toFixed(3), "°C"],
        ["Fit R²", r2.toFixed(4), `${sorted.length} pts`],
        ...(r2 < 0.9
          ? [["Warning", "Poor Boltzmann fit (R² < 0.9)", "Tm may not describe a single transition"] as string[]]
          : []),
      ],
    },
  };
}

export type DeltaTmResult =
  | {
      ok: true;
      deltaTmC: number;
      classification: string;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDeltaTmShift(input: {
  apoTmC: number;
  ligandTmC: number;
  ligandConcUm: number;
}): DeltaTmResult {
  const { apoTmC, ligandTmC, ligandConcUm } = input;
  if (![apoTmC, ligandTmC, ligandConcUm].every(Number.isFinite)) {
    return { ok: false, error: "Apo Tm, ligand Tm, and concentration must be finite numbers." };
  }
  if (ligandConcUm <= 0) {
    return { ok: false, error: "Ligand concentration must be > 0 µM." };
  }
  const deltaTmC = ligandTmC - apoTmC;
  const classification =
    deltaTmC >= 4
      ? "Strong stabilization"
      : deltaTmC >= 1.5
        ? "Moderate stabilization"
        : deltaTmC >= -1.0
          ? "Neutral / weak"
          : "Destabilizing";

  return {
    ok: true,
    deltaTmC,
    classification,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Thermal Shift (ΔTm)", `${deltaTmC >= 0 ? "+" : ""}${deltaTmC.toFixed(2)} °C`, classification],
        ["Apo / Ligand Tm", `${apoTmC.toFixed(2)} / ${ligandTmC.toFixed(2)} °C`, `${ligandConcUm} µM ligand`],
      ],
    },
  };
}

export type DsfVanthoffResult =
  | {
      ok: true;
      deltaHKjMol: number;
      deltaHKcalMol: number;
      deltaSJMolK: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDsfVanthoff(input: {
  tmC: number;
  slopeK: number;
}): DsfVanthoffResult {
  const { tmC, slopeK } = input;
  if (!Number.isFinite(tmC) || !Number.isFinite(slopeK) || tmC <= -273.15 || slopeK <= 0) {
    return { ok: false, error: "Tm must be > −273.15 °C and slope factor k must be > 0 °C." };
  }
  const R = 8.314462618;
  const tmK = tmC + 273.15;
  // ln[f/(1-f)] = (T-Tm)/k, so d lnK/dT = 1/k = dH/(R Tm^2).
  const deltaHJ = (R * tmK * tmK) / slopeK;
  const deltaHKjMol = deltaHJ / 1000;
  const deltaHKcalMol = deltaHKjMol / 4.184;
  const deltaSJMolK = deltaHJ / tmK;

  return {
    ok: true,
    deltaHKjMol,
    deltaHKcalMol,
    deltaSJMolK,
    tableData: {
      columns: ["Thermodynamic Quantity", "Value", "Units"],
      rows: [
        ["Unfolding ΔHu", deltaHKjMol.toFixed(1), "kJ/mol"],
        ["Unfolding ΔHu", deltaHKcalMol.toFixed(1), "kcal/mol"],
        ["Unfolding ΔSu", deltaSJMolK.toFixed(1), "J/(mol·K)"],
      ],
    },
  };
}
