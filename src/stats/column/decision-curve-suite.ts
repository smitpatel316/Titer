// Decision Curve Analysis (DCA): Net Benefit & Interventions Avoided (Roadmap S2-88).
import type { TableData } from "../../store/types";

export interface DcaObs {
  y: 0 | 1;
  p: number;
}

export interface DcaPoint {
  threshold: number;
  nbModel: number;
  nbAll: number;
  nbNone: number;
  niaPer100: number;
}

export interface DecisionCurveSuccess {
  ok: true;
  n: number;
  events: number;
  prevalence: number;
  focusThreshold: number;
  focusNbModel: number;
  focusNbAll: number;
  focusNiaPer100: number;
  beatsBoth: boolean;
  usableMin: number | null;
  usableMax: number | null;
  curve: DcaPoint[];
  tableData: TableData;
}

export interface DecisionCurveError {
  ok: false;
  error: string;
}

export type DecisionCurveResult = DecisionCurveSuccess | DecisionCurveError;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseDcaRows(
  text: string,
): { ok: true; rows: DcaObs[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 (y, p) observations." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 2) {
      return { ok: false, error: "Header must have 2 columns (y, p)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 10) {
    return { ok: false, error: "Enter at least 10 numeric (y, p) rows." };
  }

  const rows: DcaObs[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} expected 2 columns (y, p), got ${tokens.length}.` };
    }
    const y = parseStrictFinite(tokens[0]);
    const p = parseStrictFinite(tokens[1]);
    if (y !== 0 && y !== 1) {
      return { ok: false, error: `Row ${i + 1} outcome y must be 0 or 1.` };
    }
    if (p === null || p < 0 || p > 1) {
      return { ok: false, error: `Row ${i + 1} probability p must be between 0 and 1.` };
    }
    rows.push({ y, p });
  }
  return { ok: true, rows };
}

function evalAtThreshold(rows: DcaObs[], prev: number, pt: number): DcaPoint {
  const n = rows.length;
  let tp = 0;
  let fp = 0;
  for (let i = 0; i < n; i++) {
    if (rows[i].p >= pt) {
      if (rows[i].y === 1) tp++;
      else fp++;
    }
  }
  const odds = pt / (1 - pt);
  const nbModel = tp / n - (fp / n) * odds;
  const nbAll = prev - (1 - prev) * odds;
  const nbNone = 0;
  const niaPer100 = 100 * (nbModel - nbAll) / odds;
  return { threshold: pt, nbModel, nbAll, nbNone, niaPer100 };
}

export function analyzeDecisionCurve(input: {
  rows: DcaObs[];
  focusThreshold?: number;
}): DecisionCurveResult {
  const { rows, focusThreshold = 0.2 } = input;
  if (!Array.isArray(rows) || rows.length < 10) {
    return { ok: false, error: "Decision curve analysis requires at least 10 observations." };
  }
  if (!Number.isFinite(focusThreshold) || focusThreshold < 0.01 || focusThreshold > 0.95) {
    return { ok: false, error: "Focus threshold must be between 0.01 and 0.95." };
  }

  let events = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.y !== 0 && r.y !== 1) {
      return { ok: false, error: `Row ${i + 1} outcome y must be 0 or 1.` };
    }
    if (!Number.isFinite(r.p) || r.p < 0 || r.p > 1) {
      return { ok: false, error: `Row ${i + 1} probability p must be in [0, 1].` };
    }
    events += r.y;
  }
  if (events === 0 || events === rows.length) {
    return { ok: false, error: "Data must contain both events (y=1) and non-events (y=0)." };
  }

  const prev = events / rows.length;
  const focus = evalAtThreshold(rows, prev, focusThreshold);
  const beatsBoth = focus.nbModel > Math.max(focus.nbAll, 0) + 1e-12;

  const curve: DcaPoint[] = [];
  for (let step = 5; step <= 90; step += 5) {
    curve.push(evalAtThreshold(rows, prev, step / 100));
  }
  // Usable range = longest CONTIGUOUS run of grid thresholds beating both
  // treat-all and treat-none (earliest on ties). First-to-last would imply
  // utility at intermediate thresholds where the model actually loses.
  let usableMin: number | null = null;
  let usableMax: number | null = null;
  let runStart: number | null = null;
  let bestLen = 0;
  for (let i = 0; i <= curve.length; i++) {
    const beats =
      i < curve.length &&
      curve[i].nbModel > Math.max(curve[i].nbAll, 0) + 1e-12;
    if (beats && runStart === null) runStart = i;
    if (!beats && runStart !== null) {
      const len = i - runStart;
      if (len > bestLen) {
        bestLen = len;
        usableMin = curve[runStart].threshold;
        usableMax = curve[i - 1].threshold;
      }
      runStart = null;
    }
  }

  const tableData: TableData = {
    columns: ["Threshold", "NB (Model)", "NB (Treat All)", "NB (Treat None)", "NIA / 100"],
    rows: curve.map((c) => [
      `${(c.threshold * 100).toFixed(0)}%`,
      c.nbModel.toFixed(4),
      c.nbAll.toFixed(4),
      c.nbNone.toFixed(4),
      c.niaPer100.toFixed(1),
    ]),
  };

  return {
    ok: true,
    n: rows.length,
    events,
    prevalence: prev,
    focusThreshold,
    focusNbModel: focus.nbModel,
    focusNbAll: focus.nbAll,
    focusNiaPer100: focus.niaPer100,
    beatsBoth,
    usableMin,
    usableMax,
    curve,
    tableData,
  };
}
