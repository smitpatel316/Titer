// Stratified Mantel-Haenszel Log-Rank Survival Test (Roadmap S2-138).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type StratifiedSurvivalRow = {
  time: number;
  event: 0 | 1;
  group: 0 | 1;
  stratum: string;
};

export function parseStratifiedSurvivalText(
  text: string,
): { ok: true; rows: StratifiedSurvivalRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: StratifiedSurvivalRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 4) {
      return { ok: false, error: `Line ${i + 1} must be: time, event(0/1), group(0/1), stratum.` };
    }
    const time = parseStrictFinite(parts[0]);
    const ev = parseStrictFinite(parts[1]);
    const grp = parseStrictFinite(parts[2]);
    if (time === null || ev === null || grp === null) {
      if (
        i === 0 &&
        !/^-?\d/.test(parts[0]) &&
        /[a-zA-Z]/.test(parts[0]) &&
        !/^(nan|inf)/i.test(parts[0])
      ) {
        continue;
      }
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (time < 0) return { ok: false, error: `Line ${i + 1} time must be ≥ 0.` };
    if (ev !== 0 && ev !== 1) return { ok: false, error: `Line ${i + 1} event must be 0 or 1.` };
    if (grp !== 0 && grp !== 1) return { ok: false, error: `Line ${i + 1} group must be 0 or 1.` };
    if (!parts[3]) return { ok: false, error: `Line ${i + 1} stratum label is required.` };
    rows.push({ time, event: ev, group: grp, stratum: parts[3] });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid survival rows found." };
  }
  return { ok: true, rows };
}

export type StratumSummary = {
  stratum: string;
  n: number;
  events: number;
  obsMinusExp1: number;
  variance: number;
};

export type StratifiedLogRankResult =
  | {
      ok: true;
      n: number;
      totalEvents: number;
      strata: StratumSummary[];
      obsMinusExp1: number;
      totalVariance: number;
      chiSq: number;
      pValue: number;
      hazardRatio: number;
      hrCiLow: number;
      hrCiHigh: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeStratifiedLogRank(rows: StratifiedSurvivalRow[]): StratifiedLogRankResult {
  if (rows.length < 6) {
    return { ok: false, error: "At least 6 survival rows across ≥ 2 strata are required." };
  }
  const byStratum = new Map<string, StratifiedSurvivalRow[]>();
  let totalEvents = 0;
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time < 0) {
      return { ok: false, error: "All survival times must be finite and ≥ 0." };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: "Event indicator must be 0 (censored) or 1 (event)." };
    }
    if (r.group !== 0 && r.group !== 1) {
      return { ok: false, error: "Group indicator must be 0 or 1." };
    }
    const label = r.stratum.trim();
    if (!label) return { ok: false, error: "Stratum label cannot be empty." };
    const list = byStratum.get(label) ?? [];
    list.push({ ...r, stratum: label });
    byStratum.set(label, list);
    if (r.event === 1) totalEvents++;
  }
  if (byStratum.size < 2) {
    return { ok: false, error: "At least 2 distinct strata are required." };
  }
  if (totalEvents < 3) {
    return { ok: false, error: "At least 3 total events across strata are required." };
  }

  const strata: StratumSummary[] = [];
  let sumOE = 0;
  let sumV = 0;

  for (const [stratum, sRows] of byStratum.entries()) {
    const hasG0 = sRows.some((r) => r.group === 0);
    const hasG1 = sRows.some((r) => r.group === 1);
    if (!hasG0 || !hasG1) {
      return { ok: false, error: `Stratum "${stratum}" must contain both group 0 and group 1.` };
    }
    const eventTimes = Array.from(
      new Set(sRows.filter((r) => r.event === 1).map((r) => r.time)),
    ).sort((a, b) => a - b);

    let oe = 0;
    let v = 0;
    let events = 0;
    for (const t of eventTimes) {
      let n0 = 0;
      let n1 = 0;
      let d0 = 0;
      let d1 = 0;
      for (const r of sRows) {
        if (r.time >= t) {
          if (r.group === 0) n0++;
          else n1++;
        }
        if (r.time === t && r.event === 1) {
          if (r.group === 0) d0++;
          else d1++;
        }
      }
      const nt = n0 + n1;
      const dt = d0 + d1;
      events += dt;
      if (nt > 0) {
        const e1 = dt * (n1 / nt);
        oe += d1 - e1;
        if (nt > 1) {
          v += (n0 * n1 * dt * (nt - dt)) / (nt * nt * (nt - 1));
        }
      }
    }
    strata.push({ stratum, n: sRows.length, events, obsMinusExp1: oe, variance: v });
    sumOE += oe;
    sumV += v;
  }

  if (!(sumV > 0)) {
    return { ok: false, error: "Stratified log-rank variance is zero; check risk-set overlap." };
  }
  const chiSq = (sumOE * sumOE) / sumV;
  const pValue = chiSq === Infinity ? 0 : Math.min(1, Math.max(0, 1 - centralChiSquareCdf(chiSq, 1)));
  const logHr = sumOE / sumV;
  const seLogHr = 1 / Math.sqrt(sumV);
  // Peto log-HR explodes when variance is tiny (e.g. one group-1 subject
  // dies first among ~10k at risk: logHr ~ 1e4, HR = Infinity). Cap the
  // exponent like the Cox/Firth suites instead of leaking Infinity.
  const expCap = (v: number) => Math.exp(Math.max(-50, Math.min(50, v)));
  const hazardRatio = expCap(logHr);
  const hrCiLow = expCap(logHr - 1.95996398454 * seLogHr);
  const hrCiHigh = expCap(logHr + 1.95996398454 * seLogHr);

  return {
    ok: true,
    n: rows.length,
    totalEvents,
    strata,
    obsMinusExp1: sumOE,
    totalVariance: sumV,
    chiSq,
    pValue,
    hazardRatio,
    hrCiLow,
    hrCiHigh,
    tableData: {
      columns: ["Stratum / Overall", "n", "Events", "O₁ − E₁", "Variance"],
      rows: [
        ...strata.map((s) => [
          s.stratum,
          String(s.n),
          String(s.events),
          s.obsMinusExp1.toFixed(3),
          s.variance.toFixed(3),
        ]),
        ["Stratified Total", String(rows.length), String(totalEvents), sumOE.toFixed(3), sumV.toFixed(3)],
      ],
    },
  };
}
