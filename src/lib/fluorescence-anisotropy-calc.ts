// Fluorescence Anisotropy / Polarization, Tight-Binding Kd & Perrin Hydrodynamics (Roadmap D4-79).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type AnisotropyPoint = {
  proteinNm: number;
  r: number;
};

export function parseAnisotropyCurveText(
  text: string,
): { ok: true; points: AnisotropyPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const points: AnisotropyPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t]/).map((s) => s.trim());
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must be: [Protein](nM), r.` };
    }
    // Header row only when BOTH columns are non-numeric labels; a corrupt
    // first data row ("bad, 0.1") must error, not be silently dropped.
    if (
      i === 0 &&
      parts.every(
        (part) =>
          !/^-?\d/.test(part) && /[a-zA-Z]/.test(part) && !/^(nan|inf)/i.test(part),
      )
    ) {
      continue;
    }
    const proteinNm = parseStrictFinite(parts[0]);
    const r = parseStrictFinite(parts[1]);
    if (proteinNm === null || r === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (proteinNm < 0) {
      return { ok: false, error: `Line ${i + 1} protein concentration must be ≥ 0.` };
    }
    points.push({ proteinNm, r });
  }
  if (points.length < 5) {
    return { ok: false, error: "Enter at least 5 titration curve points." };
  }
  return { ok: true, points };
}

export type AnisotropyResult =
  | {
      ok: true;
      anisotropy: number;
      polarizationMp: number;
      totalIntensity: number;
      boundFraction: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeAnisotropyPolarization(input: {
  iParallel: number;
  iPerp: number;
  gFactor?: number;
  rFree?: number;
  rBound?: number;
  qRatio?: number;
}): AnisotropyResult {
  const { iParallel, iPerp, gFactor = 1, rFree, rBound, qRatio = 1 } = input;
  if (![iParallel, iPerp, gFactor, qRatio].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Intensities, G-factor, and Q ratio must be finite and > 0." };
  }
  const corrPerp = gFactor * iPerp;
  const totalIntensity = iParallel + 2 * corrPerp;
  const anisotropy = (iParallel - corrPerp) / totalIntensity;
  const polarizationMp = 1000 * ((iParallel - corrPerp) / (iParallel + corrPerp));

  let boundFraction: number | null = null;
  if ((rFree === undefined) !== (rBound === undefined)) {
    return { ok: false, error: "Provide both rFree and rBound, or omit both." };
  }
  if (rFree !== undefined && rBound !== undefined) {
    if (!Number.isFinite(rFree) || !Number.isFinite(rBound) || !(rBound > rFree)) {
      return { ok: false, error: "rBound must be finite and strictly greater than rFree." };
    }
    const num = anisotropy - rFree;
    const den = qRatio * (rBound - anisotropy) + (anisotropy - rFree);
    if (Math.abs(den) > 1e-12) {
      boundFraction = num / den;
      if (!Number.isFinite(boundFraction)) boundFraction = null;
    }
  }

    if (![anisotropy, polarizationMp, totalIntensity].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    anisotropy,
    polarizationMp,
    totalIntensity,
    boundFraction,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Anisotropy (r)", anisotropy.toFixed(4), "unitless"],
        ["Polarization (P)", polarizationMp.toFixed(1), "mP"],
        ["Total Intensity (I∥ + 2GI⊥)", totalIntensity.toFixed(1), "RFU"],
        ...(boundFraction !== null
          ? [["Bound Fraction (fb)", `${(100 * boundFraction).toFixed(1)}%`, `Q = ${qRatio}`]]
          : []),
        ...(boundFraction !== null && (boundFraction < 0 || boundFraction > 1)
          ? [["Warning", "fb outside [0, 1]", "r outside [rFree, rBound]; check endpoints"]]
          : []),
        ...(rFree !== undefined && rBound !== undefined && boundFraction === null
          ? [["Warning", "fb undefined", "Q(rBound − r) + (r − rFree) ≈ 0"]]
          : []),
      ],
    },
  };
}

export type AnisotropyKdResult =
  | {
      ok: true;
      kdNm: number;
      r2: number;
      deltaMp: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitAnisotropyKd(input: {
  points: AnisotropyPoint[];
  tracerConcNm: number;
  rFree: number;
  rBound: number;
}): AnisotropyKdResult {
  const { points, tracerConcNm, rFree, rBound } = input;
  if (![tracerConcNm, rFree, rBound].every(Number.isFinite)) {
    return { ok: false, error: "Tracer concentration, rFree, and rBound must be finite." };
  }
  if (tracerConcNm <= 0 || !(rBound > rFree)) {
    return { ok: false, error: "Tracer [L] must be > 0 and rBound > rFree." };
  }
  if (!Array.isArray(points) || points.length < 5) {
    return { ok: false, error: "At least 5 titration points are required." };
  }
  const posCount = points.filter((p) => p.proteinNm > 0).length;
  if (posCount < 3 || points.some((p) => !Number.isFinite(p.proteinNm) || !Number.isFinite(p.r) || p.proteinNm < 0)) {
    return { ok: false, error: "Titration requires non-negative concentrations with ≥ 3 positive points." };
  }

  const lt = tracerConcNm;
  const span = rBound - rFree;
  const sse = (logKd: number) => {
    const kd = Math.exp(logKd);
    let err = 0;
    for (const p of points) {
      const b = lt + p.proteinNm + kd;
      const disc = Math.max(0, b * b - 4 * lt * p.proteinNm);
      const fb = (b - Math.sqrt(disc)) / (2 * lt);
      const pred = rFree + span * fb;
      const d = p.r - pred;
      err += d * d;
    }
    return err;
  };

  const posConcs = points.filter((p) => p.proteinNm > 0).map((p) => p.proteinNm);
  const loAll = Math.log(Math.max(1e-6, Math.min(...posConcs) * 0.01));
  const hiAll = Math.log(Math.max(...posConcs) * 100);
  let best = loAll;
  let bestSse = Infinity;
  const grid = 80;
  for (let i = 0; i <= grid; i++) {
    const x = loAll + ((hiAll - loAll) * i) / grid;
    const val = sse(x);
    if (val < bestSse) {
      bestSse = val;
      best = x;
    }
  }

  // Golden-section refinement
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = Math.max(loAll, best - (hiAll - loAll) / grid);
  let b = Math.min(hiAll, best + (hiAll - loAll) / grid);
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = sse(c);
  let fd = sse(d);
  for (let it = 0; it < 50; it++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = sse(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = sse(d);
    }
  }
  const bestLogKd = (a + b) / 2;
  const kdNm = Math.exp(bestLogKd);
  const finalSse = sse(bestLogKd);
  const rMean = points.reduce((s, p) => s + p.r, 0) / points.length;
  const sst = points.reduce((s, p) => s + (p.r - rMean) ** 2, 0);
  const r2 = sst > 0 ? Math.max(0, 1 - finalSse / sst) : 1;
  const pFree = (3 * rFree) / (2 + rFree);
  const pBound = (3 * rBound) / (2 + rBound);
  const deltaMp = 1000 * (pBound - pFree);

    if (![kdNm, r2, deltaMp].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    kdNm,
    r2,
    deltaMp,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Dissociation Constant (Kd)", kdNm < 0.01 ? kdNm.toExponential(2) : kdNm.toFixed(2), "nM"],
        ["Fit R²", r2.toFixed(4), `${points.length} pts`],
        ["Assay Window (ΔmP)", deltaMp.toFixed(1), "mP"],
      ],
    },
  };
}

export type PerrinResult =
  | {
      ok: true;
      thetaNs: number;
      rhNm: number;
      approxMwKda: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePerrinHydrodynamics(input: {
  lifetimeNs: number;
  r0: number;
  rMeasured: number;
  tempC?: number;
  viscosityCp?: number;
}): PerrinResult {
  const { lifetimeNs, r0, rMeasured, tempC = 25, viscosityCp = 0.89 } = input;
  if (![lifetimeNs, r0, rMeasured, tempC, viscosityCp].every(Number.isFinite)) {
    return { ok: false, error: "All Perrin inputs must be finite numbers." };
  }
  if (lifetimeNs <= 0 || viscosityCp <= 0 || tempC <= -273.15) {
    return { ok: false, error: "Lifetime and viscosity must be > 0; T must be > −273.15 °C." };
  }
  if (!(rMeasured > 0 && rMeasured < r0 && r0 <= 0.4)) {
    return { ok: false, error: "Anisotropy must satisfy 0 < r < r₀ ≤ 0.4." };
  }

  const thetaNs = lifetimeNs / (r0 / rMeasured - 1);
  const kB = 1.380649e-23; // J/K
  const T = tempC + 273.15;
  const eta = viscosityCp * 1e-3; // Pa·s
  const thetaSec = thetaNs * 1e-9;
  const rhM = Math.cbrt((3 * kB * T * thetaSec) / (4 * Math.PI * eta));
  const rhNm = rhM * 1e9;
  // Hydrated protein specific volume ~1.03 cm^3/g (0.73 + 0.30 hydration)
  const volCm3 = (4 / 3) * Math.PI * Math.pow(rhM * 100, 3);
  const approxMwKda = (volCm3 * 6.02214076e23) / (1.03 * 1000);

    if (![thetaNs, rhNm, approxMwKda].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }
  return {
    ok: true,
    thetaNs,
    rhNm,
    approxMwKda,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Rotational Corr. Time (θ)", thetaNs.toFixed(2), "ns"],
        ["Hydrodynamic Radius (Rh)", rhNm.toFixed(2), "nm"],
        ["Approx. Hydrated MW", approxMwKda.toFixed(1), "kDa"],
      ],
    },
  };
}
