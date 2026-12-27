// Harrell's C-Index & Somers' Dxy with O(n²) Delete-1 Jackknife SE (Roadmap S2-106).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface ConcordanceRow {
  time: number;
  event: 0 | 1;
  risk: number;
}

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseConcordanceRows(
  text: string,
): { ok: true; rows: ConcordanceRow[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows as: time, event (0/1), risk_score." };
  }
  const rows: ConcordanceRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "time, event, risk".` };
    }
    const t = parseStrictFinite(parts[0]);
    const e = parseStrictFinite(parts[1]);
    const r = parseStrictFinite(parts[2]);
    if (t === null || e === null || r === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    if (t <= 0) {
      return { ok: false, error: `Line ${i + 1}: time must be > 0.` };
    }
    if (e !== 0 && e !== 1) {
      return { ok: false, error: `Line ${i + 1}: event must be 0 or 1.` };
    }
    rows.push({ time: t, event: e, risk: r });
  }
  if (rows.length === 0) {
    return { ok: false, error: "No valid survival rows found." };
  }
  return { ok: true, rows };
}

export type HarrellCResult =
  | {
      ok: true;
      n: number;
      events: number;
      comparablePairs: number;
      concordantPairs: number;
      discordantPairs: number;
      tiedPairs: number;
      cIndex: number;
      somersDxy: number;
      se: number;
      ciLow: number;
      ciHigh: number;
      zStat: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeHarrellCIndex(rows: ConcordanceRow[]): HarrellCResult {
  const n = rows.length;
  if (n < 5) {
    return { ok: false, error: "At least 5 observations are required." };
  }
  let events = 0;
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time <= 0 || !Number.isFinite(r.risk)) {
      return { ok: false, error: "Times must be > 0 and risk scores must be finite." };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: "Event indicators must be 0 or 1." };
    }
    if (r.event === 1) events++;
  }
  if (events < 2) {
    return { ok: false, error: "At least 2 uncensored events are required." };
  }

  let comparablePairs = 0;
  let concordantPairs = 0;
  let discordantPairs = 0;
  let tiedPairs = 0;

  // Per-subject contribution counts for exact O(n²) delete-1 jackknife
  const subComp = new Array<number>(n).fill(0);
  const subScore = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const ri = rows[i];
      const rj = rows[j];
      let a: ConcordanceRow | null = null;
      let b: ConcordanceRow | null = null;
      if (ri.time < rj.time && ri.event === 1) {
        a = ri;
        b = rj;
      } else if (rj.time < ri.time && rj.event === 1) {
        a = rj;
        b = ri;
      } else if (ri.time === rj.time && ri.event !== rj.event) {
        a = ri.event === 1 ? ri : rj;
        b = ri.event === 1 ? rj : ri;
      }
      if (!a || !b) continue;

      comparablePairs++;
      subComp[i]++;
      subComp[j]++;
      let credit = 0.5;
      if (a.risk > b.risk) {
        concordantPairs++;
        credit = 1;
      } else if (a.risk < b.risk) {
        discordantPairs++;
        credit = 0;
      } else {
        tiedPairs++;
      }
      subScore[i] += credit;
      subScore[j] += credit;
    }
  }

  if (comparablePairs === 0) {
    return { ok: false, error: "No comparable pairs found." };
  }

  const totalScore = concordantPairs + 0.5 * tiedPairs;
  const cIndex = totalScore / comparablePairs;
  const somersDxy = 2 * cIndex - 1;

  // Exact delete-1 jackknife SE
  const looVals: number[] = [];
  for (let i = 0; i < n; i++) {
    const compMinus = comparablePairs - subComp[i];
    if (compMinus > 0) {
      looVals.push((totalScore - subScore[i]) / compMinus);
    }
  }
  const m = looVals.length;
  const meanLoo = looVals.reduce((s, v) => s + v, 0) / m;
  const jkVar = ((m - 1) / m) * looVals.reduce((s, v) => s + (v - meanLoo) * (v - meanLoo), 0);
  const se = Math.sqrt(Math.max(0, jkVar));
  const ciLow = Math.max(0, cIndex - 1.96 * se);
  const ciHigh = Math.min(1, cIndex + 1.96 * se);
  // Jackknife SE = 0 happens at C = 0 or 1 (every delete-1 fold identical):
  // that is maximal evidence against C = 0.5, not p = 1.
  const zStat = se > 0 ? (cIndex - 0.5) / se : cIndex === 0.5 ? 0 : Math.sign(cIndex - 0.5) * Infinity;
  const pValue =
    se > 0
      ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat)))))
      : cIndex === 0.5
        ? 1
        : 0;
  const fmtP = pValue < 1e-4 && pValue > 0 ? pValue.toExponential(2) : pValue.toFixed(4);

  const tableData: TableData = {
    columns: ["Metric", "Estimate", "Notes"],
    rows: [
      ["Harrell's C-index", cIndex.toFixed(4), `SE = ${se.toFixed(4)} (jackknife)`],
      ["Somers' Dxy", somersDxy.toFixed(4), "2C − 1"],
      ["95% CI", `[${ciLow.toFixed(3)}, ${ciHigh.toFixed(3)}]`, `z = ${zStat.toFixed(2)}, p = ${fmtP}`],
      ["Comparable pairs", String(comparablePairs), `${concordantPairs} conc, ${discordantPairs} disc, ${tiedPairs} tied`],
    ],
  };

  return {
    ok: true,
    n,
    events,
    comparablePairs,
    concordantPairs,
    discordantPairs,
    tiedPairs,
    cIndex,
    somersDxy,
    se,
    ciLow,
    ciHigh,
    zStat,
    pValue,
    tableData,
  };
}
