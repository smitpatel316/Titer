// Escoufier RV & Modified RV2 Multivariate Matrix Similarity (Roadmap S2-205).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

function parseBlock(raw: string, label: string): Result<{ matrix: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: `${label} needs at least 4 rows.` };
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const toks = lines[i].split(/[,\t;\s]+/).filter(Boolean);
    if (toks.length === 0) continue;
    if (toks.some((t) => /^(nan|inf(inity)?)$/i.test(t))) return { ok: false, error: `${label} row ${i + 1} contains NaN/Infinity.` };
    const nums = toks.map(Number);
    if (nums.some((v) => !Number.isFinite(v))) return { ok: false, error: `${label} row ${i + 1} contains non-numeric values.` };
    rows.push(nums);
  }
  if (rows.length < 4) return { ok: false, error: `${label} needs at least 4 numeric rows.` };
  const cols = rows[0].length;
  if (cols < 1 || rows.some((r) => r.length !== cols)) return { ok: false, error: `${label} rows must share the same column count (>=1).` };
  return { ok: true, matrix: rows };
}

export function parsePairedBlocksText(raw: string): Result<{ x: number[][]; y: number[][] }> {
  const parts = raw.trim().split(/\r?\n\s*(?:---+|\s*)\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (parts.length !== 2) return { ok: false, error: "Separate Block X and Block Y with a blank line or ---." };
  const px = parseBlock(parts[0], "Block X");
  if (!px.ok) return px;
  const py = parseBlock(parts[1], "Block Y");
  if (!py.ok) return py;
  if (px.matrix.length !== py.matrix.length) return { ok: false, error: `Block row counts must match (${px.matrix.length} vs ${py.matrix.length}).` };
  return { ok: true, x: px.matrix, y: py.matrix };
}

function centerColumns(m: number[][]): number[][] {
  const n = m.length;
  const p = m[0].length;
  const means = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) means[j] += m[i][j] / n;
  return m.map((r) => r.map((v, j) => v - means[j]));
}

function gramMatrix(m: number[][]): number[][] {
  const n = m.length;
  const p = m[0].length;
  const g: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += m[i][k] * m[j][k];
      g[i][j] = s;
      g[j][i] = s;
    }
  }
  return g;
}

function frobInner(a: number[][], b: number[][], zeroDiag: boolean): number {
  const n = a.length;
  let s = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (zeroDiag && i === j) continue;
      s += a[i][j] * b[i][j];
    }
  }
  return s;
}

function trace(a: number[][]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i][i];
  return s;
}

export interface MantelProcrustesRvResult {
  n: number;
  pX: number;
  pY: number;
  rv: number;
  rv2: number;
  expectedRv: number;
  zStat: number;
  pValue: number;
  tableData: TableData;
}

export function computeMantelProcrustesRv(input: { x: number[][]; y: number[][] }): Result<MantelProcrustesRvResult> {
  const { x, y } = input ?? {};
  if (!Array.isArray(x) || !Array.isArray(y) || x.length < 4 || x.length !== y.length) {
    return { ok: false, error: "Provide two paired blocks with matching row count n >= 4." };
  }
  const pX = x[0]?.length ?? 0;
  const pY = y[0]?.length ?? 0;
  if (pX < 1 || pY < 1 || x.some((r) => !Array.isArray(r) || r.length !== pX || r.some((v) => !Number.isFinite(v))) ||
      y.some((r) => !Array.isArray(r) || r.length !== pY || r.some((v) => !Number.isFinite(v)))) {
    return { ok: false, error: "All block entries must be finite numbers with consistent column counts." };
  }
  const n = x.length;
  const xc = centerColumns(x);
  const yc = centerColumns(y);
  const a = gramMatrix(xc);
  const b = gramMatrix(yc);
  const aa = frobInner(a, a, false);
  const bb = frobInner(b, b, false);
  if (aa <= 0 || bb <= 0 || !Number.isFinite(aa) || !Number.isFinite(bb)) return { ok: false, error: "At least one block has zero (or non-finite) variance." };
  const ab = frobInner(a, b, false);
  const rv = Math.max(0, Math.min(1, ab / Math.sqrt(aa * bb)));

  const aa0 = frobInner(a, a, true);
  const bb0 = frobInner(b, b, true);
  const ab0 = frobInner(a, b, true);
  const rv2 = aa0 > 0 && bb0 > 0 ? Math.max(-1, Math.min(1, ab0 / Math.sqrt(aa0 * bb0))) : 0;

  const m = n - 1;
  const bx = (trace(a) * trace(a)) / aa;
  const by = (trace(b) * trace(b)) / bb;
  const expectedRv = Math.sqrt(bx * by) / m;
  const varRv = Math.max(1e-12, (2 * Math.max(0, m - bx) * Math.max(0, m - by)) / (m * m * (n + 1) * (n - 2)));
  const zStat = (rv - expectedRv) / Math.sqrt(varRv);
  const pValue = Math.min(1, Math.max(0, 1 - normalCdf(zStat)));

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["Observations / cols", `${n}`, `X: ${pX} cols, Y: ${pY} cols`],
      ["Escoufier RV", rv.toFixed(4), `Expected null=${expectedRv.toFixed(4)}`],
      ["Modified RV₂", rv2.toFixed(4), "Zero-diagonal Smilde adjustment"],
      ["Standardized Z", zStat.toFixed(3), `Upper-tail p=${pValue.toFixed(4)}`],
    ],
  };

  return { ok: true, n, pX, pY, rv, rv2, expectedRv, zStat, pValue, tableData };
}