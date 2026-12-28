// IPCW Time-Dependent Sensitivity, Specificity & AUC(t0) (Roadmap S2-191).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface TimeDepRocRow {
  time: number;
  event: 0 | 1;
  marker: number;
}

export function parseTimeDepMarkerRows(raw: string): Result<{ rows: TimeDepRocRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Provide at least 4 rows (time, event, marker)." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const hasHeader = first.length === 3 && (!Number.isFinite(Number(first[0])) || !Number.isFinite(Number(first[1])) || !Number.isFinite(Number(first[2])));
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows: TimeDepRocRow[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 3) return { ok: false, error: `Row ${i + 1} must have 3 columns (time, event, marker).` };
    const time = Number(toks[0]);
    const ev = Number(toks[1]);
    const marker = Number(toks[2]);
    if (!Number.isFinite(time) || time < 0 || (ev !== 0 && ev !== 1) || !Number.isFinite(marker)) {
      return { ok: false, error: `Row ${i + 1} must have finite time >= 0, event in {0,1}, and finite marker.` };
    }
    rows.push({ time, event: ev as 0 | 1, marker });
  }
  if (rows.length < 4) return { ok: false, error: "Provide at least 4 valid observations." };
  return { ok: true, rows };
}

export interface TimeDepRocResult {
  horizon: number;
  aucAtHorizon: number;
  optimalCutoff: number;
  sensitivityAtOpt: number;
  specificityAtOpt: number;
  youdenJ: number;
  nCases: number;
  nControls: number;
  tableData: TableData;
}

export function computeTimeDependentRoc(input: {
  rows: TimeDepRocRow[];
  horizon: number;
}): Result<TimeDepRocResult> {
  const { rows, horizon } = input ?? {};
  if (!Array.isArray(rows) || rows.length < 4 || !Number.isFinite(horizon) || horizon <= 0) {
    return { ok: false, error: "Provide >= 4 rows and finite horizon > 0." };
  }
  if (rows.some((r) => !Number.isFinite(r.time) || r.time < 0 || (r.event !== 0 && r.event !== 1) || !Number.isFinite(r.marker))) {
    return { ok: false, error: "All rows must have valid time >= 0, event in {0,1}, and finite marker." };
  }
  // Reverse Kaplan-Meier censoring survival G(t)
  const times = Array.from(new Set(rows.map((r) => r.time))).sort((a, b) => a - b);
  let atRisk = rows.length;
  let gSurv = 1;
  const gMap = new Map<number, number>();
  for (const t of times) {
    const atT = rows.filter((r) => r.time === t);
    const cens = atT.filter((r) => r.event === 0).length;
    gMap.set(t, gSurv);
    if (cens > 0) gSurv *= (atRisk - cens) / atRisk;
    atRisk -= atT.length;
  }
  // G(horizon): censoring survival just after horizon (previously G at the
  // last observed time, with an arbitrary 0.05 floor fabricating weights).
  let gAtHorizon = 1;
  {
    let ar = rows.length;
    for (const t of times) {
      if (t > horizon) break;
      const atT = rows.filter((r) => r.time === t);
      const cens = atT.filter((r) => r.event === 0).length;
      if (cens > 0) gAtHorizon *= (ar - cens) / ar;
      ar -= atT.length;
    }
  }
  if (gAtHorizon <= 0) return { ok: false, error: "Censoring survival G(horizon) is zero; IPCW undefined." };
  const caseRows = rows.filter((r) => r.time <= horizon && r.event === 1);
  if (caseRows.some((r) => (gMap.get(r.time) ?? 0) <= 0)) {
    return { ok: false, error: "Censoring survival is zero at a case time; IPCW undefined." };
  }
  const cases = caseRows.map((r) => ({ marker: r.marker, w: 1 / (gMap.get(r.time) ?? 1) }));
  const controls = rows.filter((r) => r.time > horizon).map((r) => ({ marker: r.marker, w: 1 / gAtHorizon }));
  if (cases.length < 1 || controls.length < 1) {
    return { ok: false, error: `Horizon ${horizon} needs >= 1 event before/at horizon and >= 1 surviving control after.` };
  }
  const sumWCase = cases.reduce((s, c) => s + c.w, 0);
  const sumWCtrl = controls.reduce((s, c) => s + c.w, 0);

  // Weighted AUC(t0) = P(M_case > M_ctrl) + 0.5 P(M_case == M_ctrl)
  let conc = 0;
  for (const ca of cases) {
    for (const co of controls) {
      if (ca.marker > co.marker) conc += ca.w * co.w;
      else if (ca.marker === co.marker) conc += 0.5 * ca.w * co.w;
    }
  }
  const aucAtHorizon = conc / (sumWCase * sumWCtrl);

  const cutoffs = Array.from(new Set(rows.map((r) => r.marker))).sort((a, b) => a - b);
  let optimalCutoff = cutoffs[0];
  let sensitivityAtOpt = 0;
  let specificityAtOpt = 0;
  let youdenJ = -1;
  for (const c of cutoffs) {
    const sens = cases.filter((x) => x.marker >= c).reduce((s, x) => s + x.w, 0) / sumWCase;
    const spec = controls.filter((x) => x.marker < c).reduce((s, x) => s + x.w, 0) / sumWCtrl;
    const j = sens + spec - 1;
    if (j > youdenJ) {
      youdenJ = j;
      optimalCutoff = c;
      sensitivityAtOpt = sens;
      specificityAtOpt = spec;
    }
  }

  const tableData: TableData = {
    columns: ["Metric", "Value", "Detail"],
    rows: [
      ["Horizon t_0", horizon.toFixed(2), `Cases=${cases.length}, Controls=${controls.length}`],
      ["IPCW AUC(t_0)", aucAtHorizon.toFixed(4), "Inverse-probability weighted"],
      ["Optimal cutoff", optimalCutoff.toFixed(3), `Youden J=${youdenJ.toFixed(3)}`],
      ["Sensitivity / Specificity", `${(sensitivityAtOpt * 100).toFixed(1)}% / ${(specificityAtOpt * 100).toFixed(1)}%`, "At optimal cutoff"],
    ],
  };

  return { ok: true, horizon, aucAtHorizon, optimalCutoff, sensitivityAtOpt, specificityAtOpt, youdenJ, nCases: cases.length, nControls: controls.length, tableData };
}
