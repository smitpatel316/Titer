// Cosinor Circadian Rhythmometry Suite (Roadmap S2-77).
import { centralFCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface CosinorPoint {
  time: number;
  value: number;
}

export interface CosinorSuccess {
  ok: true;
  n: number;
  period: number;
  alpha: number;
  mesor: number;
  beta: number;
  gamma: number;
  amplitude: number;
  acrophaseDeg: number;
  peakTime: number;
  r2: number;
  fZeroAmp: number;
  pRhythm: number;
  significantRhythm: boolean;
  seMesor: number;
  mesorCi: [number, number];
  seAmplitude: number;
  amplitudeCi: [number, number];
  sePeakTime: number | null;
  tableData: TableData;
}

export interface CosinorError {
  ok: false;
  error: string;
}

export type CosinorResult = CosinorSuccess | CosinorError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseCosinorPoints(
  text: string,
): { ok: true; points: CosinorPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 (time, value) observations." };
  }
  const points: CosinorPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must contain 2 numbers: time, value.` };
    }
    const time = parseStrictFinite(tokens[0]);
    const value = parseStrictFinite(tokens[1]);
    if (time === null || value === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid number.` };
    }
    points.push({ time, value });
  }
  return { ok: true, points };
}

function invert3x3(m: number[][]): number[][] | null {
  const aug = m.map((row, i) => [
    ...row,
    i === 0 ? 1 : 0,
    i === 1 ? 1 : 0,
    i === 2 ? 1 : 0,
  ]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    let best = Math.abs(aug[col][col]);
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(aug[r][col]) > best) {
        best = Math.abs(aug[r][col]);
        pivot = r;
      }
    }
    if (best < 1e-12) return null;
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const div = aug[col][col];
    for (let j = 0; j < 6; j++) aug[col][j] /= div;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 6; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row) => row.slice(3));
}

export function fitCosinor(input: {
  points: CosinorPoint[];
  period?: number;
  alpha?: number;
}): CosinorResult {
  const { points, period = 24, alpha = 0.05 } = input;
  if (!Array.isArray(points) || points.length < 4) {
    return { ok: false, error: "Cosinor regression requires at least 4 observations." };
  }
  if (!Number.isFinite(period) || period <= 0) {
    return { ok: false, error: "Period must be a finite number > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].time) || !Number.isFinite(points[i].value)) {
      return { ok: false, error: `Row ${i + 1} contains a non-finite value.` };
    }
  }

  const n = points.length;
  const omega = (2 * Math.PI) / period;
  const xtx = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const xty = [0, 0, 0];

  for (let i = 0; i < n; i++) {
    const c = Math.cos(omega * points[i].time);
    const s = Math.sin(omega * points[i].time);
    const row = [1, c, s];
    const y = points[i].value;
    for (let r = 0; r < 3; r++) {
      xty[r] += row[r] * y;
      for (let col = 0; col < 3; col++) {
        xtx[r][col] += row[r] * row[col];
      }
    }
  }

  const inv = invert3x3(xtx);
  if (!inv) {
    return {
      ok: false,
      error: "Sampling times are degenerate (need ≥3 distinct phases within the period).",
    };
  }

  const params = [0, 1, 2].map((r) => inv[r][0] * xty[0] + inv[r][1] * xty[1] + inv[r][2] * xty[2]);
  const [mesor, beta, gamma] = params;
  const amplitude = Math.hypot(beta, gamma);
  const theta = Math.atan2(gamma, beta);
  const phiRad = theta < 0 ? theta + 2 * Math.PI : theta;
  const peakTime = (phiRad / (2 * Math.PI)) * period;
  const acrophaseDeg = -phiRad * (180 / Math.PI);

  const meanY = points.reduce((a, p) => a + p.value, 0) / n;
  let ssTot = 0;
  let rss = 0;
  for (let i = 0; i < n; i++) {
    const y = points[i].value;
    const pred = mesor + beta * Math.cos(omega * points[i].time) + gamma * Math.sin(omega * points[i].time);
    ssTot += (y - meanY) ** 2;
    rss += (y - pred) ** 2;
  }

  const dfResid = n - 3;
  const s2 = rss / dfResid;
  const r2 = ssTot > 0 ? Math.max(0, Math.min(1, 1 - rss / ssTot)) : 0;

  const ssReg = Math.max(0, ssTot - rss);
  const fZeroAmp = s2 > 0 ? ssReg / 2 / s2 : ssTot > 0 ? 1e12 : 0;
  const pRhythm =
    s2 > 0
      ? Math.min(1, Math.max(0, 1 - centralFCdf(fZeroAmp, 2, dfResid)))
      : ssTot > 0
        ? 0
        : 1;
  const significantRhythm = pRhythm < alpha;

  const tCrit = centralTQuantile(1 - alpha / 2, dfResid);
  const seMesor = Math.sqrt(Math.max(0, s2 * inv[0][0]));
  const mesorCi: [number, number] = [mesor - tCrit * seMesor, mesor + tCrit * seMesor];

  let seAmplitude = 0;
  let sePeakTime: number | null = null;
  if (amplitude === 0) {
    // Delta method is singular at A = 0; use the mean coefficient
    // variance so a noisy zero-amplitude fit does not report CI [0, 0].
    seAmplitude = Math.sqrt(Math.max(0, (s2 * (inv[1][1] + inv[2][2])) / 2));
  } else {
    const cB = beta / amplitude;
    const cG = gamma / amplitude;
    const varA =
      s2 * (cB * cB * inv[1][1] + 2 * cB * cG * inv[1][2] + cG * cG * inv[2][2]);
    seAmplitude = Math.sqrt(Math.max(0, varA));

    const gB = -gamma / (amplitude * amplitude);
    const gG = beta / (amplitude * amplitude);
    const varPhi =
      s2 * (gB * gB * inv[1][1] + 2 * gB * gG * inv[1][2] + gG * gG * inv[2][2]);
    sePeakTime = (period / (2 * Math.PI)) * Math.sqrt(Math.max(0, varPhi));
  }
  const amplitudeCi: [number, number] = [
    Math.max(0, amplitude - tCrit * seAmplitude),
    amplitude + tCrit * seAmplitude,
  ];

  const fmtP = pRhythm < 1e-4 && pRhythm > 0 ? pRhythm.toExponential(2) : pRhythm.toFixed(4);
  const tableData: TableData = {
    columns: ["Parameter", "Estimate", "SE", "CI Low", "CI High", "Notes"],
    rows: [
      ["MESOR", mesor.toFixed(3), seMesor.toFixed(3), mesorCi[0].toFixed(3), mesorCi[1].toFixed(3), `Period = ${period}`],
      ["Amplitude (A)", amplitude.toFixed(3), seAmplitude.toFixed(3), amplitudeCi[0].toFixed(3), amplitudeCi[1].toFixed(3), `R² = ${r2.toFixed(4)}`],
      ["Peak Time", peakTime.toFixed(2), sePeakTime !== null ? sePeakTime.toFixed(2) : "—", "—", "—", `Acrophase = ${acrophaseDeg.toFixed(1)}°`],
      ["Zero-Amp F-Test", fZeroAmp.toFixed(2), `df=2,${dfResid}`, "—", "—", `p = ${fmtP} (${significantRhythm ? "Rhythmic" : "NS"})`],
    ],
  };

  return {
    ok: true,
    n,
    period,
    alpha,
    mesor,
    beta,
    gamma,
    amplitude,
    acrophaseDeg,
    peakTime,
    r2,
    fZeroAmp,
    pRhythm,
    significantRhythm,
    seMesor,
    mesorCi,
    seAmplitude,
    amplitudeCi,
    sePeakTime,
    tableData,
  };
}
