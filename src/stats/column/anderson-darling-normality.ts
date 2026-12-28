// Omnibus Normality Battery: Stephens Anderson-Darling, Jarque-Bera & D'Agostino-Pearson K^2 (Roadmap S2-162).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type NormalityParseResult =
  | { ok: true; values: number[] }
  | { ok: false; error: string };

export function parseNormalitySampleText(text: string): NormalityParseResult {
  const tokens = text.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return { ok: false, error: "Enter at least 8 numeric observations." };
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = parseStrictFinite(tokens[i]);
    if (v === null) return { ok: false, error: `Token ${i + 1} ("${tokens[i]}") is not a finite number.` };
    values.push(v);
  }
  return { ok: true, values };
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}
const normCdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

function adStephensPValue(aStar2: number): number {
  if (aStar2 >= 0.6) return Math.exp(1.2937 - 5.709 * aStar2 + 0.0186 * aStar2 * aStar2);
  if (aStar2 > 0.34) return Math.exp(0.9177 - 4.279 * aStar2 - 1.38 * aStar2 * aStar2);
  if (aStar2 > 0.2) return 1 - Math.exp(-8.318 + 42.796 * aStar2 - 59.938 * aStar2 * aStar2);
  return 1 - Math.exp(-13.436 + 101.14 * aStar2 - 223.73 * aStar2 * aStar2);
}

export type NormalityBatteryResult =
  | {
      ok: true;
      n: number;
      mean: number;
      sd: number;
      skewness: number;
      excessKurtosis: number;
      adStat: number;
      adStar2: number;
      adPValue: number;
      jbStat: number;
      jbPValue: number;
      k2Stat: number;
      k2PValue: number;
      omnibusPass: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeNormalityBattery(input: {
  values: number[];
  alpha?: number;
}): NormalityBatteryResult {
  const { values, alpha = 0.05 } = input;
  if (!Array.isArray(values) || values.length < 8) {
    return { ok: false, error: "At least 8 observations are required for the normality battery." };
  }
  if (!values.every(Number.isFinite)) {
    return { ok: false, error: "All observations must be finite numbers." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must lie in (0, 0.5)." };
  }

  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const x of values) {
    const d = x - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  const varSample = m2 / (n - 1);
  const sd = Math.sqrt(varSample);
  if (!(sd > 0)) return { ok: false, error: "Sample SD must be > 0 (all values identical)." };

  const popM2 = m2 / n;
  const popM3 = m3 / n;
  const popM4 = m4 / n;
  const skewness = popM3 / Math.pow(popM2, 1.5);
  const kurtosis = popM4 / (popM2 * popM2);
  const excessKurtosis = kurtosis - 3;

  // Anderson-Darling
  const sorted = [...values].sort((a, b) => a - b);
  let sumAd = 0;
  for (let i = 0; i < n; i++) {
    const z1 = (sorted[i] - mean) / sd;
    const z2 = (sorted[n - 1 - i] - mean) / sd;
    const f1 = Math.max(1e-15, Math.min(1 - 1e-15, normCdf(z1)));
    const f2 = Math.max(1e-15, Math.min(1 - 1e-15, 1 - normCdf(z2)));
    sumAd += (2 * (i + 1) - 1) * (Math.log(f1) + Math.log(f2));
  }
  const adStat = -n - sumAd / n;
  const adStar2 = adStat * (1 + 0.75 / n + 2.25 / (n * n));
  const adPValue = Math.max(0, Math.min(1, adStephensPValue(adStar2)));

  // Jarque-Bera
  const jbStat = (n / 6) * (skewness * skewness + (excessKurtosis * excessKurtosis) / 4);
  const jbPValue = Math.exp(-jbStat / 2);

  // D'Agostino-Pearson K^2 (exact D'Agostino skewness + Anscombe-Glynn kurtosis transforms)
  const y = skewness * Math.sqrt(((n + 1) * (n + 3)) / (6 * (n - 2)));
  const beta2Skew = (3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3)) / ((n - 2) * (n + 5) * (n + 7) * (n + 9));
  const w2 = -1 + Math.sqrt(2 * (beta2Skew - 1));
  const delta = 1 / Math.sqrt(Math.log(Math.sqrt(w2)));
  const alphaS = Math.sqrt(2 / (w2 - 1));
  const zSkew = delta * Math.log(y / alphaS + Math.sqrt((y / alphaS) ** 2 + 1));

  const eK = (3 * (n - 1)) / (n + 1);
  const vK = (24 * n * (n - 2) * (n - 3)) / ((n + 1) ** 2 * (n + 3) * (n + 5));
  const xK = (kurtosis - eK) / Math.sqrt(vK);
  const sqrtB1K =
    ((6 * (n * n - 5 * n + 2)) / ((n + 7) * (n + 9))) *
    Math.sqrt((6 * (n + 3) * (n + 5)) / (n * (n - 2) * (n - 3)));
  const aK = 6 + (8 / sqrtB1K) * (2 / sqrtB1K + Math.sqrt(1 + 4 / (sqrtB1K * sqrtB1K)));
  const term = Math.max(1e-12, (1 - 2 / aK) / (1 + xK * Math.sqrt(2 / (aK - 4))));
  const zKurt = ((1 - 2 / (9 * aK)) - Math.cbrt(term)) / Math.sqrt(2 / (9 * aK));
  const k2Stat = zSkew * zSkew + zKurt * zKurt;
  const k2PValue = Math.exp(-k2Stat / 2);

  const omnibusPass = adPValue >= alpha && jbPValue >= alpha && k2PValue >= alpha;

  return {
    ok: true,
    n,
    mean,
    sd,
    skewness,
    excessKurtosis,
    adStat,
    adStar2,
    adPValue,
    jbStat,
    jbPValue,
    k2Stat,
    k2PValue,
    omnibusPass,
    tableData: {
      columns: ["Test", "Statistic", "p-value", "Verdict"],
      rows: [
        ["Anderson–Darling (A*²)", adStar2.toFixed(4), adPValue < 0.0001 ? "<0.0001" : adPValue.toFixed(4), adPValue >= alpha ? "Normal" : "Reject"],
        ["Jarque–Bera (JB)", jbStat.toFixed(4), jbPValue < 0.0001 ? "<0.0001" : jbPValue.toFixed(4), jbPValue >= alpha ? "Normal" : "Reject"],
        ["D'Agostino–Pearson (K²)", k2Stat.toFixed(4), k2PValue < 0.0001 ? "<0.0001" : k2PValue.toFixed(4), k2PValue >= alpha ? "Normal" : "Reject"],
        ["Skew / Excess Kurtosis", `${skewness.toFixed(3)} / ${excessKurtosis.toFixed(3)}`, `n = ${n}`, omnibusPass ? "PASS" : "FAIL"],
      ],
    },
  };
}
