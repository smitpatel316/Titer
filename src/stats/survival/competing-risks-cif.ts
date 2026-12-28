// Competing Risks Cumulative Incidence Function (Aalen-Johansen + Fine-Gray Score Test) (Roadmap S2-140).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type CompetingRiskRow = {
  time: number;
  status: 0 | 1 | 2;
  group: 0 | 1;
};

export function parseCompetingRisksText(
  text: string,
): { ok: true; rows: CompetingRiskRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const rows: CompetingRiskRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length !== 3) {
      return { ok: false, error: `Line ${i + 1} must be: time, status(0/1/2), group(0/1).` };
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
    const st = parseStrictFinite(parts[1]);
    const grp = parseStrictFinite(parts[2]);
    if (time === null || st === null || grp === null) {
      return { ok: false, error: `Line ${i + 1} contains invalid numeric values.` };
    }
    if (time < 0) return { ok: false, error: `Line ${i + 1} time must be ≥ 0.` };
    if (st !== 0 && st !== 1 && st !== 2) {
      return { ok: false, error: `Line ${i + 1} status must be 0 (censored), 1 (primary), or 2 (competing).` };
    }
    if (grp !== 0 && grp !== 1) {
      return { ok: false, error: `Line ${i + 1} group must be 0 or 1.` };
    }
    rows.push({ time, status: st, group: grp });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid competing-risks rows found." };
  }
  return { ok: true, rows };
}

export type CompetingRisksResult =
  | {
      ok: true;
      n: number;
      primaryEvents: number;
      competingEvents: number;
      horizon: number;
      cif1Group0: number;
      cif1Group1: number;
      cif2Group0: number;
      cif2Group1: number;
      naiveKm1Group0: number;
      naiveKm1Group1: number;
      score: number;
      variance: number;
      chiSq: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

function computeGroupCif(groupRows: CompetingRiskRow[], horizon: number) {
  const eventTimes = Array.from(
    new Set(groupRows.filter((r) => r.status !== 0 && r.time <= horizon).map((r) => r.time)),
  ).sort((a, b) => a - b);

  let s = 1;
  let sKm1 = 1;
  let cif1 = 0;
  let cif2 = 0;

  for (const t of eventTimes) {
    let atRisk = 0;
    let d1 = 0;
    let d2 = 0;
    for (const r of groupRows) {
      if (r.time >= t) atRisk++;
      if (r.time === t) {
        if (r.status === 1) d1++;
        else if (r.status === 2) d2++;
      }
    }
    if (atRisk > 0) {
      cif1 += s * (d1 / atRisk);
      cif2 += s * (d2 / atRisk);
      s *= 1 - (d1 + d2) / atRisk;
      sKm1 *= 1 - d1 / atRisk;
    }
  }
  return { cif1, cif2, naiveKm1: 1 - sKm1 };
}

function makeCensoringSurvival(groupRows: CompetingRiskRow[]) {
  const censorTimes = Array.from(
    new Set(groupRows.filter((r) => r.status === 0).map((r) => r.time)),
  ).sort((a, b) => a - b);
  const points: { t: number; g: number }[] = [];
  let g = 1;
  for (const t of censorTimes) {
    let atRisk = 0;
    let c = 0;
    for (const r of groupRows) {
      if (r.time >= t) atRisk++;
      if (r.time === t && r.status === 0) c++;
    }
    if (atRisk > 0) {
      g *= 1 - c / atRisk;
      points.push({ t, g: Math.max(g, 1e-6) });
    }
  }
  return (time: number, inclusive: boolean) => {
    let val = 1;
    for (const p of points) {
      if (inclusive ? p.t <= time : p.t < time) val = p.g;
      else break;
    }
    return val;
  };
}

export function computeCompetingRisksCif(input: {
  rows: CompetingRiskRow[];
  horizon: number;
}): CompetingRisksResult {
  const { rows, horizon } = input;
  if (rows.length < 6) {
    return { ok: false, error: "At least 6 rows are required for competing-risks CIF analysis." };
  }
  if (!Number.isFinite(horizon) || horizon <= 0) {
    return { ok: false, error: "Evaluation horizon must be finite and > 0." };
  }
  let primaryEvents = 0;
  let competingEvents = 0;
  const g0: CompetingRiskRow[] = [];
  const g1: CompetingRiskRow[] = [];
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time < 0) {
      return { ok: false, error: "All times must be finite and ≥ 0." };
    }
    if (r.status !== 0 && r.status !== 1 && r.status !== 2) {
      return { ok: false, error: "Status must be 0 (censored), 1 (primary), or 2 (competing)." };
    }
    if (r.group !== 0 && r.group !== 1) {
      return { ok: false, error: "Group must be 0 or 1." };
    }
    if (r.status === 1) primaryEvents++;
    if (r.status === 2) competingEvents++;
    if (r.group === 0) g0.push(r);
    else g1.push(r);
  }
  if (g0.length === 0 || g1.length === 0) {
    return { ok: false, error: "Both group 0 and group 1 must contain observations." };
  }
  if (primaryEvents < 2) {
    return { ok: false, error: "At least 2 primary events (status = 1) are required." };
  }

  const c0 = computeGroupCif(g0, horizon);
  const c1 = computeGroupCif(g1, horizon);

  // Fine-Gray subdistribution score test (beta = 0) with within-group IPCW weights
  const G0 = makeCensoringSurvival(g0);
  const G1 = makeCensoringSurvival(g1);
  const primaryTimes = Array.from(
    new Set(rows.filter((r) => r.status === 1).map((r) => r.time)),
  ).sort((a, b) => a - b);

  let score = 0;
  let variance = 0;
  for (const t of primaryTimes) {
    let r0 = 0;
    let r1 = 0;
    let d1 = 0;
    let dTotal = 0;
    let riskCount = 0;
    for (const r of g0) {
      if (r.time >= t) { r0 += 1; riskCount++; }
      else if (r.status === 2) { r0 += G0(t, false) / G0(r.time, true); riskCount++; }
      if (r.time === t && r.status === 1) dTotal++;
    }
    for (const r of g1) {
      if (r.time >= t) { r1 += 1; riskCount++; }
      else if (r.status === 2) { r1 += G1(t, false) / G1(r.time, true); riskCount++; }
      if (r.time === t && r.status === 1) {
        d1++;
        dTotal++;
      }
    }
    const rTot = r0 + r1;
    if (rTot > 0 && dTotal > 0) {
      const p1 = r1 / rTot;
      score += d1 - dTotal * p1;
      // Hypergeometric tie factor on the UNWEIGHTED subdistribution risk
      // count (sweep-186): when every subject at risk has the primary event
      // at t (dTotal == riskCount) the score contribution is identically 0.
      // Using the IPCW-weighted rTot instead zeroed the variance whenever
      // censoring weights shrank rTot to/below dTotal, inflating chiSq.
      const tieFactor = riskCount > 1 ? Math.max(0, (riskCount - dTotal) / (riskCount - 1)) : 0;
      variance += dTotal * p1 * (1 - p1) * tieFactor;
    }
  }

  if (!(variance > 0)) {
    return { ok: false, error: "Subdistribution score variance is zero; check group risk-set overlap." };
  }

  const chiSq = (score * score) / variance;
  const pValue = chiSq === Infinity ? 0 : Math.min(1, Math.max(0, 1 - centralChiSquareCdf(chiSq, 1)));

  return {
    ok: true,
    n: rows.length,
    primaryEvents,
    competingEvents,
    horizon,
    cif1Group0: c0.cif1,
    cif1Group1: c1.cif1,
    cif2Group0: c0.cif2,
    cif2Group1: c1.cif2,
    naiveKm1Group0: c0.naiveKm1,
    naiveKm1Group1: c1.naiveKm1,
    score,
    variance,
    chiSq,
    pValue,
    tableData: {
      columns: ["Metric", `Group 0 (t=${horizon})`, `Group 1 (t=${horizon})`],
      rows: [
        ["CIF — Primary Event (1)", `${(100 * c0.cif1).toFixed(1)}%`, `${(100 * c1.cif1).toFixed(1)}%`],
        ["CIF — Competing Event (2)", `${(100 * c0.cif2).toFixed(1)}%`, `${(100 * c1.cif2).toFixed(1)}%`],
        ["Naive 1−KM (Event 1)", `${(100 * c0.naiveKm1).toFixed(1)}%`, `${(100 * c1.naiveKm1).toFixed(1)}%`],
        ["Subdist. Score χ² (1 df)", chiSq.toFixed(3), `p = ${pValue < 1e-4 ? pValue.toExponential(2) : pValue.toFixed(4)}`],
      ],
    },
  };
}
