// Somers' D, Goodman-Kruskal Gamma & Kendall Tau-b/c for Ordered r×c Tables (Roadmap S2-198).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseOrderedContingencyText(raw: string): Result<{ table: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { ok: false, error: "Provide at least 2 rows for an ordered r×c table." };
  const table: number[][] = [];
  let cols = 0;
  for (let r = 0; r < lines.length; r++) {
    const toks = lines[r].split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (toks.length < 2) return { ok: false, error: `Row ${r + 1} needs at least 2 columns.` };
    if (cols === 0) cols = toks.length;
    else if (toks.length !== cols) return { ok: false, error: `Row ${r + 1} has ${toks.length} columns; expected ${cols}.` };
    const vals: number[] = [];
    for (const tok of toks) {
      const n = Number(tok);
      if (!Number.isFinite(n) || n < 0) return { ok: false, error: `Invalid count "${tok}" in row ${r + 1}.` };
      vals.push(n);
    }
    table.push(vals);
  }
  return { ok: true, table };
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

export interface SomersGammaResult {
  totalN: number;
  concordant: number;
  discordant: number;
  gamma: number;
  somersDYx: number;
  somersDXy: number;
  tauB: number;
  tauC: number;
  aseGamma: number;
  zGamma: number;
  pGamma: number;
  tableData: TableData;
}

export function computeSomersDGoodmanKruskal(input: { table: number[][] }): Result<SomersGammaResult> {
  const table = input?.table;
  if (!Array.isArray(table) || table.length < 2) return { ok: false, error: "Provide at least a 2×2 table." };
  const r = table.length;
  const c = table[0]?.length ?? 0;
  if (c < 2) return { ok: false, error: "Table must have at least 2 columns." };
  for (let i = 0; i < r; i++) {
    if (!Array.isArray(table[i]) || table[i].length !== c || table[i].some((v) => !Number.isInteger(v) || v < 0)) {
      return { ok: false, error: "All table counts must be finite and >= 0." };
    }
  }
  const rowSums = table.map((row) => row.reduce((a, b) => a + b, 0));
  const colSums = Array.from({ length: c }, (_, j) => table.reduce((s, row) => s + row[j], 0));
  const n = rowSums.reduce((a, b) => a + b, 0);
  if (n < 2) return { ok: false, error: "Total count must be >= 2." };

  let concordant = 0;
  let discordant = 0;
  let sumGammaTerm = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      let aij = 0;
      let dij = 0;
      for (let i2 = 0; i2 < r; i2++) {
        for (let j2 = 0; j2 < c; j2++) {
          if ((i2 > i && j2 > j) || (i2 < i && j2 < j)) aij += table[i2][j2];
          else if ((i2 > i && j2 < j) || (i2 < i && j2 > j)) dij += table[i2][j2];
        }
      }
      concordant += table[i][j] * aij;
      discordant += table[i][j] * dij;
      sumGammaTerm += table[i][j] * (aij - dij) * (aij - dij);
    }
  }
  concordant /= 2;
  discordant /= 2;
  const pPlusQ = concordant + discordant;
  if (pPlusQ <= 0) return { ok: false, error: "No concordant or discordant pairs found." };

  const P = 2 * concordant;
  const Q = 2 * discordant;
  const tx = rowSums.reduce((s, ri) => s + ri * (ri - 1) / 2, 0);
  const ty = colSums.reduce((s, cj) => s + cj * (cj - 1) / 2, 0);
  const totalPairs = (n * (n - 1)) / 2;
  const dr = totalPairs - tx;
  const dc = totalPairs - ty;

  const gamma = (concordant - discordant) / pPlusQ;
  const somersDYx = dr > 0 ? (concordant - discordant) / dr : 0;
  const somersDXy = dc > 0 ? (concordant - discordant) / dc : 0;
  const tauB = dr > 0 && dc > 0 ? (concordant - discordant) / Math.sqrt(dr * dc) : 0;
  const m = Math.min(r, c);
  const tauC = (2 * m * (concordant - discordant)) / (n * n * (m - 1));

  // Goodman-Kruskal ASE under H0: gamma = 0 (Brown & Benedetti)
  const aseGamma = Math.sqrt(Math.max(1e-12, 16 * (
    (Q * Q * sumGammaTerm) / ((P + Q) ** 4)
  )));
  // Simpler exact asymptotic variance for gamma using (Q*A - P*D)/(P+Q)^2
  const vGamma = (4 / ((P + Q) ** 4)) * table.reduce((s, row, i) => s + row.reduce((sr, nij, j) => {
    let aij = 0; let dij = 0;
    for (let i2 = 0; i2 < r; i2++) for (let j2 = 0; j2 < c; j2++) {
      if ((i2 > i && j2 > j) || (i2 < i && j2 < j)) aij += table[i2][j2];
      else if ((i2 > i && j2 < j) || (i2 < i && j2 > j)) dij += table[i2][j2];
    }
    return sr + nij * ((Q * aij - P * dij) ** 2);
  }, 0), 0);
  const aseExact = Math.sqrt(Math.max(0, vGamma));
  // At gamma=+-1 the ASE is 0 (boundary); the old 1e-12 floor gave z~1e6 and
  // p=0 even for a 2-observation table. Report no significance claim there.
  const zGamma = aseExact > 0 ? gamma / aseExact : 0;
  const pGamma = aseExact > 0 ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zGamma))))) : 1;
  void aseGamma;

  const tableData: TableData = {
    columns: ["Measure", "Value", "Detail"],
    rows: [
      ["Goodman-Kruskal γ", gamma.toFixed(4), `ASE=${aseExact.toFixed(4)}, p=${pGamma.toFixed(4)}`],
      ["Somers' D(Y|X) / D(X|Y)", `${somersDYx.toFixed(4)} / ${somersDXy.toFixed(4)}`, "Directional"],
      ["Kendall's τ_b / τ_c", `${tauB.toFixed(4)} / ${tauC.toFixed(4)}`, `${r}×${c}, N=${n}`],
      ["Pairs (P / Q)", `${concordant} / ${discordant}`, "Concordant / Discordant"],
    ],
  };

  return { ok: true, totalN: n, concordant, discordant, gamma, somersDYx, somersDXy, tauB, tauC, aseGamma: aseExact, zGamma, pGamma, tableData };
}
