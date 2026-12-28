// Exact Equicorrelated Dunnett Many-to-One Multiple Comparisons (Roadmap S2-155).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface DunnettGroupInput {
  name: string;
  values: number[];
}

export type DunnettParseResult =
  | { ok: true; groups: DunnettGroupInput[] }
  | { ok: false; error: string };

export function parseDunnettGroupsText(text: string): DunnettParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter at least 2 groups (GroupName: v1, v2, ...)." };
  }

  const groups: DunnettGroupInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const colonIdx = line.indexOf(":");
    let name: string;
    let body: string;
    if (colonIdx >= 0) {
      name = line.slice(0, colonIdx).trim();
      body = line.slice(colonIdx + 1).trim();
    } else {
      const parts = line.split(/[,\t;]+/).map((p) => p.trim());
      if (i === 0 && parts.length >= 2) {
        const p0 = parts[0];
        if (!/^-?\d/.test(p0) && /[a-zA-Z]/.test(p0) && !/^(nan|inf)/i.test(p0)) {
          // Could be a named group row "Control, 1.2, 1.4" or a header row "Group, Values"
          const tailAllNum = parts.slice(1).every((t) => parseStrictFinite(t) !== null);
          if (!tailAllNum) continue;
        }
      }
      if (parts.length < 3) {
        return { ok: false, error: `Row ${i + 1}: expected "Group: v1, v2, ..." or "Group, v1, v2, ...".` };
      }
      if (/^(nan|inf(inity)?)$/i.test(parts[0])) {
        return { ok: false, error: `Row ${i + 1}: invalid group token "${parts[0]}".` };
      }
      name = parts[0];
      body = parts.slice(1).join(",");
    }

    const tokens = body
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    if (tokens.length < 2) {
      return { ok: false, error: `Group "${name || i + 1}" needs at least 2 numeric observations.` };
    }
    const values: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const v = parseStrictFinite(tokens[j]);
      if (v === null) {
        return { ok: false, error: `Group "${name || i + 1}", value ${j + 1} ("${tokens[j]}") is not finite.` };
      }
      values.push(v);
    }
    groups.push({ name: name || `G${groups.length + 1}`, values });
  }

  if (groups.length < 2) {
    return { ok: false, error: "At least 2 groups (control + >= 1 treatment) are required." };
  }
  return { ok: true, groups };
}

function logGamma(z: number): number {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  let x = 0.99999999999980993;
  const zm = z - 1;
  for (let i = 0; i < p.length; i++) x += p[i] / (zm + i + 1);
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}

function normCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

// 24-point Gauss-Legendre nodes/weights on [-1, 1] computed once via Newton iteration.
function buildGaussLegendre(n: number): { x: number[]; w: number[] } {
  const x = new Array<number>(n);
  const w = new Array<number>(n);
  const m = (n + 1) >> 1;
  for (let i = 0; i < m; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let pp = 0;
    for (let it = 0; it < 20; it++) {
      let p1 = 1;
      let p2 = 0;
      for (let j = 1; j <= n; j++) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j;
      }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const dz = p1 / pp;
      z -= dz;
      if (Math.abs(dz) < 1e-14) break;
    }
    x[i] = -z;
    x[n - 1 - i] = z;
    const wi = 2 / ((1 - z * z) * pp * pp);
    w[i] = wi;
    w[n - 1 - i] = wi;
  }
  return { x, w };
}

const GL_24 = buildGaussLegendre(24);
const GL_32 = buildGaussLegendre(32);

function dunnettCdf(
  c: number,
  df: number,
  lambdas: number[],
  as: number[],
  alternative: "two-sided" | "greater" | "less",
): number {
  if (c <= 0 && alternative === "two-sided") return 0;

  // Inner quadrature over Z ~ N(0,1) on [-7, 7]
  const zHalf = 7;
  // Outer quadrature over S = sqrt(U/df) where U ~ chi2(df)
  const halfDf = df / 2;
  const logConst = Math.log(2) + halfDf * Math.log(halfDf) - logGamma(halfDf);
  const sMode = df > 1 ? Math.sqrt((df - 1) / df) : 0.2;
  const sigmaS = 1 / Math.sqrt(2 * df);
  const sLo = Math.max(1e-6, df <= 4 ? 1e-6 : sMode - 8 * sigmaS);
  const sHi = df <= 4 ? 8 : sMode + 9 * sigmaS;
  const sMid = 0.5 * (sLo + sHi);
  const sHalf = 0.5 * (sHi - sLo);

  const m = lambdas.length;
  let outer = 0;
  for (let i = 0; i < GL_32.x.length; i++) {
    const s = sMid + sHalf * GL_32.x[i];
    const logPdfS = logConst + (df - 1) * Math.log(s) - halfDf * s * s;
    const pdfS = Math.exp(logPdfS);
    if (pdfS < 1e-16) continue;

    let inner = 0;
    for (let j = 0; j < GL_24.x.length; j++) {
      const z = zHalf * GL_24.x[j];
      const phiZ = INV_SQRT_2PI * Math.exp(-0.5 * z * z);
      let prod = 1;
      for (let g = 0; g < m; g++) {
        const lam = lambdas[g];
        const a = as[g];
        if (alternative === "two-sided") {
          const pHi = normCdf((c * s + lam * z) / a);
          const pLo = normCdf((-c * s + lam * z) / a);
          prod *= Math.max(0, pHi - pLo);
        } else {
          // By symmetry of standard equicorrelated t, both greater and less share the upper-tail critical CDF
          prod *= normCdf((c * s + lam * z) / a);
        }
      }
      inner += GL_24.w[j] * phiZ * prod;
    }
    outer += GL_32.w[i] * pdfS * inner * zHalf;
  }
  return Math.max(0, Math.min(1, outer * sHalf));
}

function dunnettCritical(
  alpha: number,
  df: number,
  lambdas: number[],
  as: number[],
  alternative: "two-sided" | "greater" | "less",
): number {
  const target = 1 - alpha;
  let lo = 0;
  let hi = 6;
  while (dunnettCdf(hi, df, lambdas, as, alternative) < target && hi < 60) {
    hi *= 1.5;
  }
  for (let it = 0; it < 50; it++) {
    const mid = 0.5 * (lo + hi);
    if (dunnettCdf(mid, df, lambdas, as, alternative) < target) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-6) break;
  }
  return 0.5 * (lo + hi);
}

export interface DunnettComparison {
  treatment: string;
  control: string;
  diff: number;
  se: number;
  tStat: number;
  ciLow: number;
  ciHigh: number;
  adjPValue: number;
  significant: boolean;
}

export type DunnettResult =
  | {
      ok: true;
      controlName: string;
      alternative: "two-sided" | "greater" | "less";
      alpha: number;
      df: number;
      pooledSd: number;
      criticalValue: number;
      comparisons: DunnettComparison[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDunnettManyToOne(input: {
  groups: DunnettGroupInput[];
  controlIndex?: number;
  alpha?: number;
  alternative?: "two-sided" | "greater" | "less";
}): DunnettResult {
  const { groups, controlIndex = 0, alpha = 0.05, alternative = "two-sided" } = input;
  if (alternative !== "two-sided" && alternative !== "greater" && alternative !== "less") {
    return { ok: false, error: 'alternative must be "two-sided", "greater", or "less".' };
  }
  if (!Array.isArray(groups) || groups.length < 2) {
    return { ok: false, error: "At least 2 groups are required." };
  }
  if (!Number.isInteger(controlIndex) || controlIndex < 0 || controlIndex >= groups.length) {
    return { ok: false, error: `controlIndex must be an integer in [0, ${groups.length - 1}].` };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "alpha must lie in (0, 0.5)." };
  }

  const means: number[] = [];
  const ns: number[] = [];
  let ssWithin = 0;
  let totalN = 0;

  for (let g = 0; g < groups.length; g++) {
    const grp = groups[g];
    if (!grp || !Array.isArray(grp.values) || grp.values.length < 2) {
      return { ok: false, error: `Group ${g + 1} must have at least 2 observations.` };
    }
    if (!grp.values.every(Number.isFinite)) {
      return { ok: false, error: `Group "${grp.name}" contains non-finite values.` };
    }
    const n = grp.values.length;
    const mean = grp.values.reduce((a, b) => a + b, 0) / n;
    for (const v of grp.values) ssWithin += (v - mean) ** 2;
    means.push(mean);
    ns.push(n);
    totalN += n;
  }

  const df = totalN - groups.length;
  if (df <= 0) return { ok: false, error: "Pooled degrees of freedom must be > 0." };
  const pooledVar = ssWithin / df;
  const pooledSd = Math.sqrt(pooledVar);
  if (!(pooledSd > 0)) {
    return { ok: false, error: "Pooled within-group SD must be > 0 (all values identical)." };
  }

  const n0 = ns[controlIndex];
  const m0 = means[controlIndex];
  const controlName = groups[controlIndex].name || `G${controlIndex + 1}`;
  const treatIndices = groups.map((_, i) => i).filter((i) => i !== controlIndex);
  const lambdas = treatIndices.map((i) => Math.sqrt(ns[i] / (ns[i] + n0)));
  const as = lambdas.map((l) => Math.sqrt(1 - l * l));

  const criticalValue = dunnettCritical(alpha, df, lambdas, as, alternative);

  const comparisons: DunnettComparison[] = treatIndices.map((i) => {
    const treatment = groups[i].name || `G${i + 1}`;
    const diff = means[i] - m0;
    const se = pooledSd * Math.sqrt(1 / ns[i] + 1 / n0);
    const tStat = diff / se;
    const ciLow =
      alternative === "less" ? -Infinity : diff - criticalValue * se;
    const ciHigh =
      alternative === "greater" ? Infinity : diff + criticalValue * se;
    const statForP =
      alternative === "two-sided"
        ? Math.abs(tStat)
        : alternative === "greater"
          ? tStat
          : -tStat;
    const adjPValue =
      alternative === "two-sided"
        ? Math.max(0, Math.min(1, 1 - dunnettCdf(statForP, df, lambdas, as, "two-sided")))
        : statForP <= 0
          ? 1
          : Math.max(0, Math.min(1, 1 - dunnettCdf(statForP, df, lambdas, as, alternative)));
    return {
      treatment,
      control: controlName,
      diff,
      se,
      tStat,
      ciLow,
      ciHigh,
      adjPValue,
      significant: adjPValue < alpha,
    };
  });

  return {
    ok: true,
    controlName,
    alternative,
    alpha,
    df,
    pooledSd,
    criticalValue,
    comparisons,
    tableData: {
      columns: ["Comparison", "Diff", "SE", "t", "CI Low", "CI High", "Adj p", "Sig"],
      rows: comparisons.map((c) => [
        `${c.treatment} vs ${c.control}`,
        c.diff.toFixed(4),
        c.se.toFixed(4),
        c.tStat.toFixed(3),
        Number.isFinite(c.ciLow) ? c.ciLow.toFixed(4) : "−∞",
        Number.isFinite(c.ciHigh) ? c.ciHigh.toFixed(4) : "+∞",
        c.adjPValue < 0.0001 ? "<0.0001" : c.adjPValue.toFixed(4),
        c.significant ? "Yes" : "No",
      ]),
    },
  };
}
