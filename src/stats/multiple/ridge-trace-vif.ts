// Ridge Trace / VIF Collinearity Sensitivity (Roadmap S2-134).
// Standardized predictors: VIF_j = (R^-1)_jj from the predictor
// correlation matrix R, condition number sqrt(lambda_max/lambda_min)
// of R (Jacobi eigenvalues), and the ridge trace of standardized
// coefficients beta(lambda) = (R + lambda I)^-1 r_xy across a lambda
// grid, with OLS (lambda = 0) as the reference row.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseMatrixText(
  text: string,
): { ok: true; rows: number[][] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    const row: number[] = [];
    for (const p of parts) {
      const v = parseStrictFinite(p);
      if (v === null) return { ok: false, error: `Row ${i + 1} contains a non-finite number.` };
      row.push(v);
    }
    if (rows.length > 0 && row.length !== rows[0].length)
      return { ok: false, error: `Row ${i + 1} has ${row.length} columns, expected ${rows[0].length}.` };
    rows.push(row);
  }
  if (rows.length === 0) return { ok: false, error: "No valid rows found." };
  return { ok: true, rows };
}

function invert(a: number[][]): number[][] | null {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    const d = m[col][col];
    m[col] = m[col].map((v) => v / d);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r][col];
      m[r] = m[r].map((v, j) => v - factor * m[col][j]);
    }
  }
  return m.map((row) => row.slice(n));
}

function jacobiEigenvalues(aIn: number[][]): number[] {
  const n = aIn.length;
  const a = aIn.map((row) => row.slice());
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
      const c = Math.cos(theta); const s = Math.sin(theta);
      for (let i = 0; i < n; i++) {
        const aip = a[i][p]; const aiq = a[i][q];
        a[i][p] = c * aip - s * aiq; a[i][q] = s * aip + c * aiq;
      }
      for (let i = 0; i < n; i++) {
        const api = a[p][i]; const aqi = a[q][i];
        a[p][i] = c * api - s * aqi; a[q][i] = s * api + c * aqi;
      }
    }
  }
  return a.map((row, i) => row[i]);
}

export type RidgeVifResult =
  | {
      ok: true; n: number; p: number; vif: number[]; maxVif: number;
      conditionNumber: number;
      trace: Array<{ lambda: number; beta: number[]; betaNorm: number }>;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeRidgeVif(
  predictors: number[][], y: number[],
  lambdas: number[] = [0, 0.01, 0.1, 0.5, 1, 5, 10],
): RidgeVifResult {
  if (!Array.isArray(predictors) || predictors.length < 6)
    return { ok: false, error: "At least 6 observations (rows) are required." };
  const n = predictors.length;
  const p = Array.isArray(predictors[0]) ? predictors[0].length : 0;
  if (p < 2 || p > 8) return { ok: false, error: "Between 2 and 8 predictor columns are supported." };
  if (!Array.isArray(y) || y.length !== n)
    return { ok: false, error: "Response y must have one value per row." };
  if (n <= p + 1) return { ok: false, error: "More observations than predictors + 1 are required." };
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(predictors[i]) || predictors[i].length !== p)
      return { ok: false, error: `Row ${i + 1} must have ${p} predictor values.` };
    for (const v of predictors[i]) if (!Number.isFinite(v)) return { ok: false, error: `Row ${i + 1} is not finite.` };
    if (!Number.isFinite(y[i])) return { ok: false, error: `Response ${i + 1} is not finite.` };
  }
  if (!Array.isArray(lambdas) || lambdas.length === 0 || lambdas.some((l) => !(l >= 0) || !Number.isFinite(l)))
    return { ok: false, error: "Ridge lambdas must all be finite and >= 0." };
  const cols = Array.from({ length: p }, (_, j) => predictors.map((r) => r[j]));
  const standardize = (v: number[], label: string): number[] | string => {
    const m = v.reduce((s, x) => s + x, 0) / n;
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
    if (!(sd > 0)) return `${label} has zero variance.`;
    return v.map((x) => (x - m) / sd);
  };
  const zCols: number[][] = [];
  for (let j = 0; j < p; j++) {
    const z = standardize(cols[j], `Predictor ${j + 1}`);
    if (typeof z === "string") return { ok: false, error: z };
    zCols.push(z);
  }
  const zy = standardize(y, "Response y");
  if (typeof zy === "string") return { ok: false, error: zy };
  const corr = zCols.map((a) => zCols.map((b) =>
    a.reduce((s, v, i) => s + v * b[i], 0) / (n - 1)));
  const rxy = zCols.map((a) => a.reduce((s, v, i) => s + v * zy[i], 0) / (n - 1));
  const corrInv = invert(corr);
  if (corrInv === null)
    return { ok: false, error: "Predictor correlation matrix is singular (exact collinearity); VIF is infinite." };
  const vif = corrInv.map((row, j) => row[j]);
  const eigenvalues = jacobiEigenvalues(corr);
  const lamMax = Math.max(...eigenvalues); const lamMin = Math.min(...eigenvalues);
  if (!(lamMin > 0) || vif.some((v) => !Number.isFinite(v) || v < 1 - 1e-9))
    return { ok: false, error: "Predictor correlation matrix is numerically singular; VIF/condition number are not finite." };
  const conditionNumber = Math.sqrt(lamMax / lamMin);
  const trace = lambdas.map((lambda) => {
    const shifted = corr.map((row, i) => row.map((v, j) => v + (i === j ? lambda : 0)));
    const inv = invert(shifted);
    const beta = inv === null ? rxy.map(() => Number.NaN)
      : inv.map((row) => row.reduce((s, v, j) => s + v * rxy[j], 0));
    return { lambda, beta, betaNorm: Math.sqrt(beta.reduce((s, v) => s + v ** 2, 0)) };
  });
  const f = (v: number) => v.toFixed(4);
  return {
    ok: true, n, p, vif, maxVif: Math.max(...vif), conditionNumber, trace,
    tableData: {
      columns: ["Lambda", ...Array.from({ length: p }, (_, j) => `beta X${j + 1} (VIF ${f(vif[j])})`), "|beta|"],
      rows: trace.map((t) => [String(t.lambda), ...t.beta.map(f), f(t.betaNorm)]),
    },
  };
}
