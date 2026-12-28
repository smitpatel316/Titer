// McDonald's Omega, Cronbach's Alpha, Spearman-Brown & Guttman's Lambda-6 (Roadmap S2-183).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCronbachOmegaMatrix(raw: string): Result<{ matrix: number[][]; itemNames: string[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Provide at least 4 respondent rows (optionally preceded by a header row)." };
  }
  const splitRow = (line: string) => line.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  const firstTokens = splitRow(lines[0]);
  const isHeader = firstTokens.some((tok) => {
    const n = Number(tok);
    return !Number.isFinite(n);
  });
  if (isHeader && firstTokens.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) {
    return { ok: false, error: "Invalid header label (NaN/Inf are not allowed)." };
  }
  const itemNames = isHeader ? firstTokens : firstTokens.map((_, i) => `Item ${i + 1}`);
  const dataLines = isHeader ? lines.slice(1) : lines;
  const k = itemNames.length;
  if (k < 3) {
    return { ok: false, error: "Provide at least 3 items (columns) for McDonald's omega." };
  }
  if (dataLines.length < 4) {
    return { ok: false, error: "Provide at least 4 respondents (rows)." };
  }
  const matrix: number[][] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const toks = splitRow(dataLines[r]);
    if (toks.length !== k) {
      return { ok: false, error: `Row ${r + 1} has ${toks.length} values; expected ${k}.` };
    }
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `Invalid numeric value "${tok}" in row ${r + 1}.` };
      }
      vals.push(n);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix, itemNames };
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
  return x < (a + 1) / (a + b + 2)
    ? (bt * cf(x, a, b)) / a
    : 1 - (bt * cf(1 - x, b, a)) / b;
}

function fQuantile(p: number, df1: number, df2: number): number {
  let lo = 1e-9;
  let hi = 1e6;
  for (let i = 0; i < 80; i++) {
    const mid = Math.sqrt(lo * hi);
    const cdf = betaInc((df1 * mid) / (df1 * mid + df2), df1 / 2, df2 / 2);
    if (cdf < p) lo = mid;
    else hi = mid;
  }
  return Math.sqrt(lo * hi);
}

function invertMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    }
    if (Math.abs(aug[pivot][i]) < 1e-10) return null;
    if (pivot !== i) {
      const tmp = aug[i];
      aug[i] = aug[pivot];
      aug[pivot] = tmp;
    }
    const diag = aug[i][i];
    for (let j = 0; j < 2 * n; j++) aug[i][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = aug[r][i];
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= factor * aug[i][j];
    }
  }
  return aug.map((row) => row.slice(n));
}

function largestEigenPair(mat: number[][]): { value: number; vector: number[] } {
  const n = mat.length;
  let v = Array.from({ length: n }, (_, i) => 1 / Math.sqrt(n) + (i % 2) * 1e-3);
  let norm = Math.hypot(...v);
  v = v.map((x) => x / norm);
  let lambda = 0;
  for (let iter = 0; iter < 150; iter++) {
    const w = Array.from({ length: n }, (_, i) =>
      mat[i].reduce((acc, aij, j) => acc + aij * v[j], 0),
    );
    const nextLambda = v.reduce((acc, vi, i) => acc + vi * w[i], 0);
    norm = Math.hypot(...w);
    if (norm < 1e-14) return { value: 0, vector: v };
    v = w.map((x) => x / norm);
    if (Math.abs(nextLambda - lambda) < 1e-12) {
      lambda = nextLambda;
      break;
    }
    lambda = nextLambda;
  }
  const sign = v.reduce((a, b) => a + b, 0) < 0 ? -1 : 1;
  return { value: lambda, vector: v.map((x) => x * sign) };
}

function pearsonCorr(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

export interface ItemReliabilityRow {
  item: string;
  loading: number;
  uniqueness: number;
  alphaIfDeleted: number;
}

export interface CronbachOmegaResult {
  nRespondents: number;
  nItems: number;
  mcdonaldOmegaTotal: number;
  cronbachAlpha: number;
  alphaCiLo: number;
  alphaCiHi: number;
  spearmanBrownSplitHalf: number;
  guttmanLambda6: number;
  ridgeApplied: boolean;
  items: ItemReliabilityRow[];
  tableData: TableData;
}

export function computeCronbachMcdonaldOmega(input: {
  matrix: number[][];
  itemNames?: string[];
}): Result<CronbachOmegaResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 4) {
    return { ok: false, error: "Provide at least 4 respondent rows." };
  }
  const k = matrix[0]?.length ?? 0;
  if (k < 3) {
    return { ok: false, error: "Provide at least 3 items (columns)." };
  }
  const n = matrix.length;
  const itemNames = input.itemNames && input.itemNames.length === k
    ? input.itemNames
    : Array.from({ length: k }, (_, i) => `Item ${i + 1}`);
  for (let r = 0; r < n; r++) {
    if (!Array.isArray(matrix[r]) || matrix[r].length !== k) {
      return { ok: false, error: `Row ${r + 1} length mismatch; expected ${k}.` };
    }
    for (let c = 0; c < k; c++) {
      if (!Number.isFinite(matrix[r][c])) {
        return { ok: false, error: `Non-finite value at row ${r + 1}, col ${c + 1}.` };
      }
    }
  }

  const means = Array.from({ length: k }, (_, j) =>
    matrix.reduce((s, row) => s + row[j], 0) / n,
  );
  const cov: number[][] = Array.from({ length: k }, () => Array<number>(k).fill(0));
  for (let i = 0; i < k; i++) {
    for (let j = i; j < k; j++) {
      let s = 0;
      for (let r = 0; r < n; r++) s += (matrix[r][i] - means[i]) * (matrix[r][j] - means[j]);
      const c = s / (n - 1);
      cov[i][j] = c;
      cov[j][i] = c;
    }
  }
  for (let j = 0; j < k; j++) {
    if (cov[j][j] <= 0) {
      return { ok: false, error: `Item "${itemNames[j]}" has zero variance.` };
    }
  }
  const sds = Array.from({ length: k }, (_, j) => Math.sqrt(cov[j][j]));
  const corr: number[][] = Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (_, j) => cov[i][j] / (sds[i] * sds[j])),
  );

  // Total variance and Cronbach's alpha
  const sumItemVar = cov.reduce((s, row, i) => s + row[i], 0);
  const totalVar = cov.reduce((s, row) => s + row.reduce((a, b) => a + b, 0), 0);
  if (totalVar <= 0) {
    return { ok: false, error: "Total scale variance is zero." };
  }
  const cronbachAlpha = (k / (k - 1)) * (1 - sumItemVar / totalVar);

  // Feldt (1965) exact F-distribution 95% CI for Cronbach's alpha
  const df1 = n - 1;
  const df2 = (n - 1) * (k - 1);
  const alphaCiLo = 1 - (1 - cronbachAlpha) * fQuantile(0.975, df1, df2);
  const alphaCiHi = 1 - (1 - cronbachAlpha) * fQuantile(0.025, df1, df2);

  // Spearman-Brown odd/even split-half reliability
  const oddTotals = matrix.map((row) => row.filter((_, j) => j % 2 === 0).reduce((a, b) => a + b, 0));
  const evenTotals = matrix.map((row) => row.filter((_, j) => j % 2 === 1).reduce((a, b) => a + b, 0));
  const rHalf = pearsonCorr(oddTotals, evenTotals);
  const spearmanBrownSplitHalf = Math.abs(1 + rHalf) > 1e-12 ? (2 * rHalf) / (1 + rHalf) : 0;

  // Correlation inverse for Guttman's lambda-6 and SMC initial communalities
  let ridgeApplied = false;
  let invR = invertMatrix(corr);
  if (!invR) {
    ridgeApplied = true;
    const ridged = corr.map((row, i) => row.map((v, j) => (i === j ? v + 1e-4 : v)));
    invR = invertMatrix(ridged);
  }
  const smcs = Array.from({ length: k }, (_, j) => {
    if (!invR || invR[j][j] <= 1e-12) return 0.5;
    const smc = 1 - 1 / invR[j][j];
    return Math.min(0.999, Math.max(0, smc)); // SMC can legitimately be ~0/negative
  });
  const sumErrorVar = cov.reduce((s, row, j) => s + row[j] * (1 - smcs[j]), 0);
  const guttmanLambda6 = 1 - sumErrorVar / totalVar;

  // 1-factor principal-axis factoring on covariance matrix
  let communalities = smcs.map((smc, j) => smc * cov[j][j]);
  let loadings = Array<number>(k).fill(0);
  for (let iter = 0; iter < 60; iter++) {
    const reduced = cov.map((row, i) => row.map((v, j) => (i === j ? communalities[i] : v)));
    const { value, vector } = largestEigenPair(reduced);
    const scale = Math.sqrt(Math.max(0, value));
    const nextLoadings = vector.map((vi, i) => {
      const cap = Math.sqrt(cov[i][i] * 0.999);
      const raw = vi * scale;
      return Math.max(-cap, Math.min(cap, raw));
    });
    const nextComm = nextLoadings.map((l) => l * l);
    const maxDiff = nextComm.reduce((m, c, i) => Math.max(m, Math.abs(c - communalities[i])), 0);
    loadings = nextLoadings;
    communalities = nextComm;
    if (maxDiff < 1e-8) break;
  }
  const uniquenesses = loadings.map((l, j) => Math.max(1e-6 * cov[j][j], cov[j][j] - l * l));
  const sumLoad = loadings.reduce((a, b) => a + b, 0);
  const sumUniq = uniquenesses.reduce((a, b) => a + b, 0);
  const denom = sumLoad * sumLoad + sumUniq;
  const mcdonaldOmegaTotal = denom > 0 ? (sumLoad * sumLoad) / denom : 0;

  // Item alpha-if-deleted
  const items: ItemReliabilityRow[] = itemNames.map((item, drop) => {
    const subItemVar = sumItemVar - cov[drop][drop];
    let subTotalVar = 0;
    for (let i = 0; i < k; i++) {
      if (i === drop) continue;
      for (let j = 0; j < k; j++) {
        if (j === drop) continue;
        subTotalVar += cov[i][j];
      }
    }
    const alphaIfDeleted = subTotalVar > 1e-12 ? ((k - 1) / (k - 2)) * (1 - subItemVar / subTotalVar) : 0;
    return {
      item,
      loading: loadings[drop] / sds[drop],
      uniqueness: uniquenesses[drop] / cov[drop][drop],
      alphaIfDeleted,
    };
  });

  const tableData: TableData = {
    columns: ["Metric / Item", "Estimate", "Detail"],
    rows: [
      ["McDonald's ω_t", mcdonaldOmegaTotal.toFixed(4), "1-factor PAF"],
      ["Cronbach's α", cronbachAlpha.toFixed(4), `95% Feldt CI [${alphaCiLo.toFixed(4)}, ${alphaCiHi.toFixed(4)}]`],
      ["Spearman-Brown split-half", spearmanBrownSplitHalf.toFixed(4), "Odd/even halves"],
      ["Guttman's λ_6", guttmanLambda6.toFixed(4), ridgeApplied ? "SMC (ridge stabilized)" : "SMC exact"],
      ...items.map((it) => [
        `${it.item}`,
        `λ=${it.loading.toFixed(3)}`,
        `u²=${it.uniqueness.toFixed(3)} | α-del=${it.alphaIfDeleted.toFixed(3)}`,
      ]),
    ],
  };

  return {
    ok: true,
    nRespondents: n,
    nItems: k,
    mcdonaldOmegaTotal,
    cronbachAlpha,
    alphaCiLo,
    alphaCiHi,
    spearmanBrownSplitHalf,
    guttmanLambda6,
    ridgeApplied,
    items,
    tableData,
  };
}
