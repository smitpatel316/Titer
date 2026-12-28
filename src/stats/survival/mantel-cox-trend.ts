// Mantel-Cox / Tarone Log-Rank Test for Ordered Trend (Roadmap S2-147).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type TrendSurvivalRow = {
  time: number;
  event: 0 | 1;
  score: number;
};

export function parseTrendSurvivalText(
  text: string,
): { ok: true; rows: TrendSurvivalRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: TrendSurvivalRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 3) {
      return { ok: false, error: `Line ${i + 1} must be: time, event(0/1), group_score.` };
    }
    if (
      i === 0 &&
      !/^-?\d/.test(parts[0]) &&
      /[a-zA-Z]/.test(parts[0]) &&
      !/^(nan|inf)/i.test(parts[0])
    ) {
      continue;
    }
    const time = parseStrictFinite(parts[0]);
    const ev = parseStrictFinite(parts[1]);
    const score = parseStrictFinite(parts[2]);
    if (time === null || ev === null || score === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (time < 0) return { ok: false, error: `Line ${i + 1} time must be ≥ 0.` };
    if (ev !== 0 && ev !== 1) return { ok: false, error: `Line ${i + 1} event must be 0 or 1.` };
    rows.push({ time, event: ev, score });
  }
  if (rows.length === 0) return { ok: false, error: "No valid survival rows found." };
  return { ok: true, rows };
}

export type TrendGroupSummary = {
  score: number;
  n: number;
  observed: number;
  expected: number;
  oeRatio: number;
};

export type MantelCoxTrendResult =
  | {
      ok: true;
      n: number;
      events: number;
      groups: TrendGroupSummary[];
      trendStat: number;
      trendVar: number;
      chiSqTrend: number;
      pTrend: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMantelCoxTrend(rows: TrendSurvivalRow[]): MantelCoxTrendResult {
  if (!Array.isArray(rows) || rows.length < 9) {
    return { ok: false, error: "At least 9 rows across ≥ 3 ordered groups are required." };
  }
  let events = 0;
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time < 0) {
      return { ok: false, error: "All survival times must be finite and ≥ 0." };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: "Event indicator must be 0 (censored) or 1 (event)." };
    }
    if (!Number.isFinite(r.score)) {
      return { ok: false, error: "All group scores must be finite numbers." };
    }
    if (r.event === 1) events++;
  }
  if (events < 4) return { ok: false, error: "At least 4 events are required." };

  const scores = Array.from(new Set(rows.map((r) => r.score))).sort((a, b) => a - b);
  if (scores.length < 3) {
    return { ok: false, error: "At least 3 distinct ordered group scores are required." };
  }
  const scoreIdx = new Map(scores.map((s, i) => [s, i]));
  // Scale-safe standardization: raw mean/squared deviations overflow at
  // |score| ~1e200 (and underflow at ~1e-200), zeroing zScores and refusing
  // a trend statistic that is exactly affine-invariant in the scores.
  const shift = scores[0];
  const range = scores[scores.length - 1] - shift;
  const scaled = Number.isFinite(range)
    ? scores.map((v) => (v - shift) / range)
    : scores.map((v) => v / Math.max(...scores.map((s) => Math.abs(s))));
  const wMean = scaled.reduce((a, b) => a + b, 0) / scaled.length;
  const wSd = Math.sqrt(scaled.reduce((s, v) => s + (v - wMean) ** 2, 0) / scaled.length);
  const zScores = scaled.map((v) => (v - wMean) / wSd);

  const gCount = scores.length;
  const obs = new Array<number>(gCount).fill(0);
  const exp = new Array<number>(gCount).fill(0);
  const nTotal = new Array<number>(gCount).fill(0);
  for (const r of rows) nTotal[scoreIdx.get(r.score)!]++;

  const eventTimes = Array.from(
    new Set(rows.filter((r) => r.event === 1).map((r) => r.time)),
  ).sort((a, b) => a - b);

  let trendStat = 0;
  let trendVar = 0;

  for (const t of eventTimes) {
    const ng = new Array<number>(gCount).fill(0);
    const dg = new Array<number>(gCount).fill(0);
    let N = 0;
    let D = 0;
    for (const r of rows) {
      const idx = scoreIdx.get(r.score)!;
      if (r.time >= t) {
        ng[idx]++;
        N++;
      }
      if (r.time === t && r.event === 1) {
        dg[idx]++;
        D++;
      }
    }
    if (N === 0 || D === 0) continue;
    let sumZn = 0;
    let sumZ2n = 0;
    for (let g = 0; g < gCount; g++) {
      const eg = D * (ng[g] / N);
      obs[g] += dg[g];
      exp[g] += eg;
      trendStat += zScores[g] * (dg[g] - eg);
      sumZn += zScores[g] * ng[g];
      sumZ2n += zScores[g] * zScores[g] * ng[g];
    }
    if (N > 1) {
      const factor = (D * (N - D)) / (N * N * (N - 1));
      trendVar += factor * (N * sumZ2n - sumZn * sumZn);
    }
  }

  if (!(trendVar > 0)) {
    return { ok: false, error: "Log-rank trend variance is zero; check risk-set overlap." };
  }

  const chiSqTrend = (trendStat * trendStat) / trendVar;
  const pTrend = chiSqTrend === Infinity ? 0 : Math.min(1, Math.max(0, 1 - centralChiSquareCdf(chiSqTrend, 1)));
  const groups: TrendGroupSummary[] = scores.map((score, g) => ({
    score,
    n: nTotal[g],
    observed: obs[g],
    expected: exp[g],
    // Undefined (not 0 = "protective") when the group was never at risk at
    // an event time, so expected events are 0.
    oeRatio: exp[g] > 0 ? obs[g] / exp[g] : NaN,
  }));

  return {
    ok: true,
    n: rows.length,
    events,
    groups,
    trendStat,
    trendVar,
    chiSqTrend,
    pTrend,
    tableData: {
      columns: ["Group Score", "n", "Observed", "Expected", "O / E"],
      rows: [
        ...groups.map((g) => [
          String(g.score),
          String(g.n),
          String(g.observed),
          g.expected.toFixed(2),
          Number.isFinite(g.oeRatio) ? g.oeRatio.toFixed(2) : "—",
        ]),
        [
          "Trend Test",
          String(rows.length),
          `χ² = ${chiSqTrend.toFixed(3)}`,
          "df = 1",
          pTrend < 1e-4 ? pTrend.toExponential(2) : pTrend.toFixed(4),
        ],
      ],
    },
  };
}
