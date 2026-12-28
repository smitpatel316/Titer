// Cochran's Q Test for Repeated Binary Outcomes + Holm-McNemar Post-Hoc (Roadmap S2-190).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseCochranQMatrixText(raw: string): Result<{ matrix: number[][]; condNames: string[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Provide at least 4 subject rows (0/1)." };
  const splitRow = (l: string) => l.split(/[,\t;\s]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const isHeader = first.some((tok) => tok !== "0" && tok !== "1");
  if (isHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) {
    return { ok: false, error: "Header contains invalid label (NaN/Inf)." };
  }
  const condNames = isHeader ? first : first.map((_, i) => `C${i + 1}`);
  const dataLines = isHeader ? lines.slice(1) : lines;
  const k = condNames.length;
  if (k < 3) return { ok: false, error: "Provide at least 3 conditions (columns)." };
  if (dataLines.length < 4) return { ok: false, error: "Provide at least 4 subjects (rows)." };
  const matrix: number[][] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const toks = splitRow(dataLines[r]);
    if (toks.length !== k) return { ok: false, error: `Row ${r + 1} has ${toks.length} values; expected ${k}.` };
    const vals: number[] = [];
    for (const tok of toks) {
      if (tok !== "0" && tok !== "1") return { ok: false, error: `Row ${r + 1} must be binary (0 or 1); got "${tok}".` };
      vals.push(Number(tok));
    }
    matrix.push(vals);
  }
  return { ok: true, matrix, condNames };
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

function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

export interface CochranQPair {
  a: string;
  b: string;
  discordantB: number;
  discordantC: number;
  pRaw: number;
  pHolm: number;
}

export interface CochranQResult {
  nSubjects: number;
  kConditions: number;
  qStat: number;
  df: number;
  pValue: number;
  etaQ2: number;
  berryMielkeR: number;
  rates: Array<{ name: string; positiveRate: number }>;
  pairs: CochranQPair[];
  tableData: TableData;
}

export function computeCochranQRepeated(input: {
  matrix: number[][];
  condNames?: string[];
}): Result<CochranQResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 4) return { ok: false, error: "Provide at least 4 subjects." };
  const k = matrix[0]?.length ?? 0;
  const n = matrix.length;
  if (k < 3) return { ok: false, error: "Provide at least 3 conditions." };
  const condNames = input.condNames && input.condNames.length === k ? input.condNames : Array.from({ length: k }, (_, i) => `C${i + 1}`);
  for (let r = 0; r < n; r++) {
    if (!Array.isArray(matrix[r]) || matrix[r].length !== k || matrix[r].some((v) => v !== 0 && v !== 1)) {
      return { ok: false, error: `Row ${r + 1} must contain ${k} binary values (0 or 1).` };
    }
  }
  const colTotals = Array.from({ length: k }, (_, j) => matrix.reduce((s, row) => s + row[j], 0));
  const rowTotals = matrix.map((row) => row.reduce((s, v) => s + v, 0));
  const sumT = colTotals.reduce((a, b) => a + b, 0);
  const sumT2 = colTotals.reduce((a, b) => a + b * b, 0);
  const sumL = rowTotals.reduce((a, b) => a + b, 0);
  const sumL2 = rowTotals.reduce((a, b) => a + b * b, 0);
  const denom = k * sumL - sumL2;
  if (denom <= 0) return { ok: false, error: "All subjects are tied across all conditions (zero discordant variance)." };
  const qStat = ((k - 1) * (k * sumT2 - sumT * sumT)) / denom;
  const df = k - 1;
  const pValue = Math.min(1, Math.max(0, 1 - gammaP(df / 2, qStat / 2)));
  const etaQ2 = qStat / (n * df);

  // Berry-Mielke chance-corrected R
  const pBar = sumL / (n * k);
  const deltaExpected = 2 * pBar * (1 - pBar);
  let discordSum = 0;
  for (let i = 0; i < n; i++) {
    for (let j1 = 0; j1 < k; j1++) {
      for (let j2 = j1 + 1; j2 < k; j2++) {
        discordSum += Math.abs(matrix[i][j1] - matrix[i][j2]);
      }
    }
  }
  const deltaObs = discordSum / (n * ((k * (k - 1)) / 2));
  const berryMielkeR = deltaExpected > 0 ? 1 - deltaObs / deltaExpected : 0;

  // Pairwise McNemar chi2 + Holm-Bonferroni
  const pairs: CochranQPair[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      let b = 0;
      let c = 0;
      for (let r = 0; r < n; r++) {
        if (matrix[r][i] === 1 && matrix[r][j] === 0) b++;
        else if (matrix[r][i] === 0 && matrix[r][j] === 1) c++;
      }
      const chi2 = b + c > 0 ? ((Math.abs(b - c) - 0) ** 2) / (b + c) : 0;
      // Exact two-sided binomial McNemar for few discordant pairs (the
      // chi-square approximation fabricates small p there, e.g. b=5,c=0).
      let pRaw = 1;
      if (b + c > 0 && b + c < 25) {
        const m = b + c;
        const kMin = Math.min(b, c);
        let tail = 0;
        let term = Math.pow(0.5, m);
        for (let kk = 0; kk <= kMin; kk++) {
          if (kk > 0) term *= (m - kk + 1) / kk;
          tail += term;
        }
        pRaw = Math.min(1, 2 * tail);
      } else if (b + c > 0) {
        pRaw = Math.min(1, Math.max(0, 1 - gammaP(0.5, chi2 / 2)));
      }
      pairs.push({ a: condNames[i], b: condNames[j], discordantB: b, discordantC: c, pRaw, pHolm: pRaw });
    }
  }
  const order = pairs.map((_, idx) => idx).sort((i, j) => pairs[i].pRaw - pairs[j].pRaw);
  let runMax = 0;
  order.forEach((idx, rank) => {
    const adj = Math.min(1, pairs[idx].pRaw * (order.length - rank));
    runMax = Math.max(runMax, adj);
    pairs[idx].pHolm = runMax;
  });

  const rates = condNames.map((name, j) => ({ name, positiveRate: colTotals[j] / n }));
  const tableData: TableData = {
    columns: ["Metric / Pair", "Value", "Detail"],
    rows: [
      ["Cochran's Q", qStat.toFixed(3), `df=${df}, p=${pValue.toFixed(4)}`],
      ["Effect size (η_Q² / R)", `${etaQ2.toFixed(3)} / ${berryMielkeR.toFixed(3)}`, `n=${n}, k=${k}`],
      ...rates.map((r) => [`Rate (${r.name})`, `${(r.positiveRate * 100).toFixed(1)}%`, "Positive fraction"]),
      ...pairs.map((p) => [`${p.a} vs ${p.b}`, `b=${p.discordantB}, c=${p.discordantC}`, `p_Holm=${p.pHolm.toFixed(4)}`]),
    ],
  };

  return { ok: true, nSubjects: n, kConditions: k, qStat, df, pValue, etaQ2, berryMielkeR, rates, pairs, tableData };
}
