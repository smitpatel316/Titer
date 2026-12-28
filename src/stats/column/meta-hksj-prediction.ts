// Random-Effects Meta-Analysis with Hartung-Knapp-Sidik-Jonkman (HKSJ) CI & Prediction Interval (Roadmap S2-170).
import type { TableData } from "../../store/types";

export type Result<T> = { ok: true } & T | { ok: false; error: string };
const BAD_LABEL = /^(nan|inf(inity)?)$/i;
const VALID_ESTIMATORS = ["paule-mandel", "dl"] as const;
export type Tau2Estimator = (typeof VALID_ESTIMATORS)[number];

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function logGamma(z: number): number {
  const c = [
    76.1800917294715, -86.5053203294168, 24.0140982408309,
    -1.23173957245016, 0.00120865097386618, -5.395239384953e-6,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number): number => {
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let num = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      h *= d * c;
      num = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + num * d;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = 1 + num / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const p = 0.5 * betaInc(x, df / 2, 0.5);
  return t >= 0 ? 1 - p : p;
}

function tInv(p: number, df: number): number {
  if (p <= 0.5) return -tInv(1 - p, df);
  let lo = 0;
  let hi = 2;
  while (tCdf(hi, df) < p && hi < 1e6) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const gln = logGamma(a);
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 300; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-13) break;
    }
    return Math.min(1, Math.max(0, sum * Math.exp(-x + a * Math.log(x) - gln)));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 300; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  return Math.min(1, Math.max(0, 1 - Math.exp(-x + a * Math.log(x) - gln) * h));
}

export interface MetaStudyRow {
  study: string;
  effect: number;
  se: number;
}

export function parseMetaStudiesText(text: string): Result<{ studies: MetaStudyRow[] }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const studies: MetaStudyRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (parts.length !== 3) return { ok: false, error: `Row ${i + 1}: expected 3 columns (study, effect, se).` };
    const [study, eStr, seStr] = parts;
    if (i === 0 && parseStrictFinite(eStr) === null && parseStrictFinite(seStr) === null && !BAD_LABEL.test(study)) continue;
    if (!study || BAD_LABEL.test(study)) return { ok: false, error: `Row ${i + 1}: study label cannot be empty, NaN, or Infinity.` };
    const effect = parseStrictFinite(eStr);
    const se = parseStrictFinite(seStr);
    if (effect === null || se === null || se <= 0) {
      return { ok: false, error: `Row ${i + 1}: effect must be finite and se must be > 0.` };
    }
    studies.push({ study, effect, se });
  }
  if (studies.length < 2) return { ok: false, error: "Need at least 2 studies." };
  return { ok: true, studies };
}

export interface MetaHksjResult {
  k: number;
  estimator: Tau2Estimator;
  estimate: number;
  seHksj: number;
  hksjLo: number;
  hksjHi: number;
  dlLo: number;
  dlHi: number;
  piLo: number | null;
  piHi: number | null;
  tau2: number;
  i2: number;
  qStat: number;
  qPValue: number;
  qKh: number;
  tableData: TableData;
}

export function computeMetaHksjPrediction(input: {
  studies: MetaStudyRow[];
  estimator?: string;
  alpha?: number;
}): Result<MetaHksjResult> {
  const { studies, estimator = "paule-mandel", alpha = 0.05 } = input ?? {};
  if (!VALID_ESTIMATORS.includes(estimator as Tau2Estimator)) {
    return { ok: false, error: `estimator must be one of ${VALID_ESTIMATORS.join(", ")}.` };
  }
  const est = estimator as Tau2Estimator;
  if (!Array.isArray(studies) || studies.length < 2) return { ok: false, error: "Provide at least 2 studies." };
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) return { ok: false, error: "alpha must be in (0, 0.5)." };
  for (let i = 0; i < studies.length; i++) {
    const s = studies[i];
    if (!Number.isFinite(s.effect) || !Number.isFinite(s.se) || s.se <= 0) {
      return { ok: false, error: `Study ${i + 1}: effect must be finite and se > 0.` };
    }
  }
  const k = studies.length;
  const yi = studies.map((s) => s.effect);
  const vi = studies.map((s) => s.se * s.se);

  const qOf = (t2: number) => {
    let sw = 0;
    let swy = 0;
    for (let i = 0; i < k; i++) {
      const w = 1 / (vi[i] + t2);
      sw += w;
      swy += w * yi[i];
    }
    const mu = swy / sw;
    let q = 0;
    for (let i = 0; i < k; i++) {
      const w = 1 / (vi[i] + t2);
      q += w * (yi[i] - mu) ** 2;
    }
    return { q, mu, sw };
  };

  const fe = qOf(0);
  const qStat = fe.q;
  const qPValue = 1 - gammaP((k - 1) / 2, qStat / 2);
  const i2 = qStat > k - 1 ? ((qStat - (k - 1)) / qStat) * 100 : 0;

  let tau2 = 0;
  if (est === "dl") {
    const w0 = vi.map((v) => 1 / v);
    const sw = w0.reduce((a, b) => a + b, 0);
    const sw2 = w0.reduce((a, b) => a + b * b, 0);
    const c = sw - sw2 / sw;
    tau2 = c > 0 ? Math.max(0, (qStat - (k - 1)) / c) : 0;
  } else {
    // Paule-Mandel exact Q(tau^2) = k - 1
    if (qStat > k - 1) {
      let lo = 0;
      let hi = Math.max(1e-6, (qStat - (k - 1)) / fe.sw);
      for (let dbl = 0; dbl < 300 && qOf(hi).q > k - 1; dbl++) hi *= 2;
      for (let iter = 0; iter < 80; iter++) {
        const mid = 0.5 * (lo + hi);
        if (qOf(mid).q > k - 1) lo = mid;
        else hi = mid;
      }
      tau2 = 0.5 * (lo + hi);
    }
  }

  const re = qOf(tau2);
  const estimate = re.mu;
  const seDl = Math.sqrt(1 / re.sw);
  // Knapp-Hartung scale factor (truncated at >= 1 per Sidik-Jonkman/Röver modification)
  const qKhRaw = re.q / (k - 1);
  const qKh = Math.max(1, qKhRaw);
  const seHksj = seDl * Math.sqrt(qKh);
  const tCrit = tInv(1 - alpha / 2, k - 1);
  const hksjLo = estimate - tCrit * seHksj;
  const hksjHi = estimate + tCrit * seHksj;
  const zCrit = tInv(1 - alpha / 2, 100000);
  const dlLo = estimate - zCrit * seDl;
  const dlHi = estimate + zCrit * seDl;

  let piLo: number | null = null;
  let piHi: number | null = null;
  if (k >= 3) {
    const tPi = tInv(1 - alpha / 2, k - 2);
    const piSe = Math.sqrt(tau2 + seDl * seDl);
    piLo = estimate - tPi * piSe;
    piHi = estimate + tPi * piSe;
  }

  const tableData: TableData = {
    columns: ["Metric", "Value", "Note"],
    rows: [
      ["Pooled estimate", estimate.toFixed(4), `${est} (k=${k})`],
      [`HKSJ ${((1 - alpha) * 100).toFixed(0)}% CI`, `[${hksjLo.toFixed(4)}, ${hksjHi.toFixed(4)}]`, `t(${k - 1}), q_KH=${qKh.toFixed(3)}`],
      ["Standard RE CI", `[${dlLo.toFixed(4)}, ${dlHi.toFixed(4)}]`, `SE=${seDl.toFixed(4)}`],
      [`${((1 - alpha) * 100).toFixed(0)}% Prediction Interval`, piLo === null ? "—" : `[${piLo.toFixed(4)}, ${piHi!.toFixed(4)}]`, k >= 3 ? `t(${k - 2})` : "Needs k>=3"],
      ["τ² / I²", `${tau2.toFixed(4)} / ${i2.toFixed(1)}%`, `Q=${qStat.toFixed(3)} (p=${qPValue.toFixed(4)})`],
    ],
  };

  return { ok: true, k, estimator: est, estimate, seHksj, hksjLo, hksjHi, dlLo, dlHi, piLo, piHi, tau2, i2, qStat, qPValue, qKh, tableData };
}
