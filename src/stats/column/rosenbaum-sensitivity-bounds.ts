// Rosenbaum sensitivity bounds for matched pairs (sign-score version):
// how strong hidden bias (Gamma) must be to explain away the effect
// (Roadmap S2-218).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseMatchedDifferencesText(raw: string): Result<{ differences: number[] }> {
  const toks = raw.split(/[\s,;\t]+/).map((s) => s.trim()).filter(Boolean);
  if (toks.length < 5) return { ok: false, error: "Provide at least 5 matched-pair differences." };
  const differences: number[] = [];
  for (const t of toks) {
    if (/^(nan|inf(inity)?)$/i.test(t) || !Number.isFinite(Number(t))) {
      return { ok: false, error: `Invalid difference "${t}".` };
    }
    differences.push(Number(t));
  }
  return { ok: true, differences };
}

function logGamma(z: number): number {
  const c = [0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.5073432786869,
    -0.1385710952657201, 9.984369578019572e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const zz = z - 1;
  let x = c[0];
  for (let i = 1; i < c.length; i++) x += c[i] / (zz + i);
  const t = zz + c.length - 1.5;
  return 0.5 * Math.log(2 * Math.PI) + (zz + 0.5) * Math.log(t) - t + Math.log(x);
}

function binomialUpperTail(n: number, m: number, p: number): number {
  if (m <= 0) return 1;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let sum = 0;
  for (let k = m; k <= n; k++) {
    const logPmf = logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1)
      + k * Math.log(p) + (n - k) * Math.log(1 - p);
    sum += Math.exp(logPmf);
  }
  return Math.min(1, sum);
}

export interface RosenbaumResult {
  pairs: number;
  positive: number;
  gamma: number;
  pUpper: number;
  pLower: number;
  criticalGamma: number | null;
  tableData: TableData;
}

export function computeRosenbaumSensitivity(input: {
  differences: number[];
  gamma?: number;
}): Result<RosenbaumResult> {
  const differences = input?.differences;
  const gamma = input?.gamma ?? 1.5;
  if (!Array.isArray(differences) || differences.length < 5) {
    return { ok: false, error: "Provide at least 5 matched-pair differences." };
  }
  if (differences.length > 20000) return { ok: false, error: "Provide at most 20000 matched-pair differences." };
  if (differences.some((v) => !Number.isFinite(v))) return { ok: false, error: "Differences must be finite." };
  if (!Number.isFinite(gamma) || gamma < 1) return { ok: false, error: "Gamma must be >= 1." };
  const nonzero = differences.filter((d) => d !== 0);
  if (nonzero.length < 5) return { ok: false, error: "At least 5 pairs must have a non-zero difference." };
  const n = nonzero.length;
  const positive = nonzero.filter((d) => d > 0).length;
  // Orient so the observed effect is positive.
  const m = Math.max(positive, n - positive);
  const pUpper = binomialUpperTail(n, m, gamma / (1 + gamma));
  const pLower = binomialUpperTail(n, m, 1 / (1 + gamma));

  // Critical Gamma: upper-bound p crosses 0.05. The crossing always
  // exists for a significant-at-Gamma=1 result (upper p -> 1 as Gamma
  // grows), so expand the bracket instead of giving up at Gamma = 100
  // and mislabelling a strong effect "not significant" (sweep 186).
  let criticalGamma: number | null = null;
  if (binomialUpperTail(n, m, 0.5) < 0.05) {
    let lo = 1;
    let hi = 2;
    while (binomialUpperTail(n, m, hi / (1 + hi)) < 0.05 && hi < 2 ** 40) hi *= 2;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (binomialUpperTail(n, m, mid / (1 + mid)) < 0.05) lo = mid;
      else hi = mid;
    }
    criticalGamma = (lo + hi) / 2;
  }

  const tableData: TableData = {
    columns: ["Rosenbaum sensitivity (sign score)", "Value"],
    rows: [
      ["Non-zero pairs / in effect direction", `${n} / ${m}`],
      [`One-sided p-value bounds at Gamma = ${gamma} (effect direction)`, `${pLower.toExponential(3)} to ${pUpper.toExponential(3)}`],
      ["Critical Gamma (upper p = 0.05)", criticalGamma === null ? "not significant even at Gamma = 1" : criticalGamma.toFixed(2)],
    ],
  };
  return { ok: true, pairs: n, positive, gamma, pUpper, pLower, criticalGamma, tableData };
}
