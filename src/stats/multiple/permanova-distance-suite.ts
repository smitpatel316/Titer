// PERMANOVA Multivariate Distance Group Test (Anderson 2001) (Roadmap S2-97).
import type { TableData } from "../../store/types";

export type PermanovaMetric = "euclidean" | "manhattan" | "bray-curtis";

export interface PermanovaSample {
  group: string;
  values: number[];
}

export interface PermanovaSuccess {
  ok: true;
  metric: PermanovaMetric;
  n: number;
  kGroups: number;
  dfBetween: number;
  dfWithin: number;
  ssBetween: number;
  ssWithin: number;
  ssTotal: number;
  pseudoF: number;
  r2: number;
  pValue: number;
  iterations: number;
  tableData: TableData;
}

export interface PermanovaError {
  ok: false;
  error: string;
}

export type PermanovaResult = PermanovaSuccess | PermanovaError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parsePermanovaRows(
  text: string,
): { ok: true; samples: PermanovaSample[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 samples (group, v1, v2, ...)." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.slice(1).some((t) => parseStrictFinite(t) === null)) {
    if (first.length < 2) {
      return { ok: false, error: "Header must include group column plus >= 1 feature." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 4) {
    return { ok: false, error: "Enter at least 4 numeric sample rows." };
  }

  const cols = dataLines[0].split(/[,\t;\s]+/).length;
  if (cols < 2) {
    return { ok: false, error: "Each row must have a group label and at least 1 numeric feature." };
  }

  const samples: PermanovaSample[] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const tokens = dataLines[r].split(/[,\t;\s]+/);
    if (tokens.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${tokens.length}.` };
    }
    const group = tokens[0];
    const values: number[] = [];
    for (let c = 1; c < cols; c++) {
      const v = parseStrictFinite(tokens[c]);
      if (v === null) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is not a valid number.` };
      }
      values.push(v);
    }
    samples.push({ group, values });
  }
  return { ok: true, samples };
}

function pairDistanceSq(a: number[], b: number[], metric: PermanovaMetric): number {
  if (metric === "euclidean") {
    let s = 0;
    for (let j = 0; j < a.length; j++) {
      const d = a[j] - b[j];
      s += d * d;
    }
    return s;
  }
  if (metric === "manhattan") {
    let s = 0;
    for (let j = 0; j < a.length; j++) s += Math.abs(a[j] - b[j]);
    return s * s;
  }
  // Bray-Curtis
  let num = 0;
  let den = 0;
  for (let j = 0; j < a.length; j++) {
    num += Math.abs(a[j] - b[j]);
    den += a[j] + b[j];
  }
  const d = den > 0 ? num / den : 0;
  return d * d;
}

export function analyzePermanova(input: {
  samples: PermanovaSample[];
  metric?: PermanovaMetric;
  nPerm?: number;
  seed?: number;
}): PermanovaResult {
  const { samples, metric = "euclidean", nPerm = 999, seed = 42 } = input;
  if (!Array.isArray(samples) || samples.length < 4) {
    return { ok: false, error: "PERMANOVA requires at least 4 samples." };
  }
  if (!Number.isInteger(nPerm) || nPerm < 99 || nPerm > 5000) {
    return { ok: false, error: "Permutations must be an integer between 99 and 5,000." };
  }
  if (!Number.isInteger(seed)) {
    return { ok: false, error: "Seed must be an integer." };
  }

  const n = samples.length;
  const p = samples[0]?.values?.length ?? 0;
  if (p < 1) {
    return { ok: false, error: "At least 1 numeric feature is required." };
  }

  const groupMap = new Map<string, number>();
  const labels = new Int32Array(n);
  const groupCounts: number[] = [];

  for (let i = 0; i < n; i++) {
    const s = samples[i];
    if (!Array.isArray(s.values) || s.values.length !== p || s.values.some((v) => !Number.isFinite(v))) {
      return { ok: false, error: `Sample ${i + 1} has invalid or non-finite values.` };
    }
    if (metric === "bray-curtis" && s.values.some((v) => v < 0)) {
      return { ok: false, error: "Bray–Curtis dissimilarity requires non-negative values." };
    }
    let gid = groupMap.get(s.group);
    if (gid === undefined) {
      gid = groupCounts.length;
      groupMap.set(s.group, gid);
      groupCounts.push(0);
    }
    labels[i] = gid;
    groupCounts[gid]++;
  }

  const kGroups = groupCounts.length;
  if (kGroups < 2 || groupCounts.some((c) => c < 2)) {
    return { ok: false, error: "PERMANOVA requires at least 2 groups with >= 2 samples per group." };
  }

  // Pseudo-F / R2 / permutation p are invariant to a common rescaling
  // of the values, so scale by the max |value| first: unscaled d^2
  // overflows to Infinity at |v| ~ 1e200 (F = NaN, fabricated
  // p = 1/(nPerm+1)) and underflows to 0 at |v| ~ 1e-200 (F = 0).
  // Reported SS are rescaled back below (Bray-Curtis SS are already
  // dimensionless, so they are not rescaled).
  const valueScale = samples.reduce(
    (m, s) => s.values.reduce((mm, v) => Math.max(mm, Math.abs(v)), m),
    0,
  );
  const scaledValues =
    valueScale > 0 ? samples.map((s) => s.values.map((v) => v / valueScale)) : samples.map((s) => s.values);

  // Precompute symmetric D^2 matrix
  const d2 = new Float64Array(n * n);
  let totalPairSum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const val = pairDistanceSq(scaledValues[i], scaledValues[j], metric);
      d2[i * n + j] = val;
      d2[j * n + i] = val;
      totalPairSum += val;
    }
  }
  const ssTotal = totalPairSum / n;
  const dfBetween = kGroups - 1;
  const dfWithin = n - kGroups;

  const evalPseudoF = (grp: Int32Array) => {
    const gSum = new Float64Array(kGroups);
    for (let i = 0; i < n; i++) {
      const gi = grp[i];
      const rowOff = i * n;
      for (let j = i + 1; j < n; j++) {
        if (grp[j] === gi) gSum[gi] += d2[rowOff + j];
      }
    }
    let ssW = 0;
    for (let g = 0; g < kGroups; g++) ssW += gSum[g] / groupCounts[g];
    const ssBRaw = ssTotal - ssW;
    const ssB = ssBRaw < 0 && ssBRaw > -1e-12 * Math.max(ssTotal, 1e-300) ? 0 : ssBRaw;
    const msB = ssB / dfBetween;
    const msW = ssW / dfWithin;
    // Exact-zero tests only: pseudo-F is scale-invariant, so absolute
    // thresholds would zero it for data at ~1e-9 scale (d^2 ~ 1e-18).
    const f = msW > 0 ? msB / msW : msB > 0 ? Infinity : 0;
    return { ssB, ssW, f };
  };

  const obs = evalPseudoF(labels);
  const r2 = ssTotal > 0 ? obs.ssB / ssTotal : 0;

  // Deterministic permutation test
  const rng = mulberry32(seed);
  const perm = new Int32Array(labels);
  let extreme = 0;
  for (let b = 0; b < nPerm; b++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = perm[i];
      perm[i] = perm[j];
      perm[j] = tmp;
    }
    const pf = evalPseudoF(perm);
    const tol = Number.isFinite(obs.f) ? 1e-12 * Math.max(1, Math.abs(obs.f)) : 0;
    if (pf.f >= obs.f - tol) extreme++;
  }
  const pValue = (extreme + 1) / (nPerm + 1);

  const ssFactor = metric === "bray-curtis" || valueScale === 0 ? 1 : valueScale * valueScale;
  const ssBetweenOut = obs.ssB * ssFactor;
  const ssWithinOut = obs.ssW * ssFactor;
  const ssTotalOut = ssTotal * ssFactor;
  const fmtSs = (v: number) => (Number.isFinite(v) ? v.toFixed(4) : "Inf");
  const fmtF = Number.isFinite(obs.f) ? obs.f.toFixed(3) : "Inf";
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);
  const tableData: TableData = {
    columns: ["Source", "df", "SS", "Pseudo-F", "R² / p-value"],
    rows: [
      ["Groups", String(dfBetween), fmtSs(ssBetweenOut), fmtF, `R² = ${(r2 * 100).toFixed(1)}%`],
      ["Residual", String(dfWithin), fmtSs(ssWithinOut), "—", `p = ${fmtP}`],
      ["Total", String(n - 1), fmtSs(ssTotalOut), metric, `${nPerm} permutations`],
    ],
  };

  return {
    ok: true,
    metric,
    n,
    kGroups,
    dfBetween,
    dfWithin,
    ssBetween: ssBetweenOut,
    ssWithin: ssWithinOut,
    ssTotal: ssTotalOut,
    pseudoF: obs.f,
    r2,
    pValue,
    iterations: nPerm,
    tableData,
  };
}
