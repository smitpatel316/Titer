// Net Reclassification Improvement (NRI) & Integrated Discrimination Improvement (IDI) (Roadmap S2-93).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface ReclassObs {
  y: 0 | 1;
  pOld: number;
  pNew: number;
}

export interface NetReclassSuccess {
  ok: true;
  n: number;
  events: number;
  nonEvents: number;
  cutoff: number;
  nriEventCont: number;
  nriNonEventCont: number;
  nriCont: number;
  seNriCont: number;
  zNriCont: number;
  pNriCont: number;
  nriEventCat: number;
  nriNonEventCat: number;
  nriCat: number;
  seNriCat: number;
  zNriCat: number;
  pNriCat: number;
  idi: number;
  seIdi: number;
  zIdi: number;
  pIdi: number;
  tableData: TableData;
}

export interface NetReclassError {
  ok: false;
  error: string;
}

export type NetReclassResult = NetReclassSuccess | NetReclassError;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseReclassRows(
  text: string,
): { ok: true; rows: ReclassObs[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 (y, pOld, pNew) observations." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.some((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 3) {
      return { ok: false, error: "Header must have 3 columns (y, pOld, pNew)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 10) {
    return { ok: false, error: "Enter at least 10 numeric (y, pOld, pNew) rows." };
  }

  const rows: ReclassObs[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 3) {
      return { ok: false, error: `Row ${i + 1} expected 3 columns (y, pOld, pNew), got ${tokens.length}.` };
    }
    const y = parseStrictFinite(tokens[0]);
    const pOld = parseStrictFinite(tokens[1]);
    const pNew = parseStrictFinite(tokens[2]);
    if (y !== 0 && y !== 1) {
      return { ok: false, error: `Row ${i + 1} outcome y must be 0 or 1.` };
    }
    if (pOld === null || pOld < 0 || pOld > 1 || pNew === null || pNew < 0 || pNew > 1) {
      return { ok: false, error: `Row ${i + 1} probabilities must be between 0 and 1.` };
    }
    rows.push({ y, pOld, pNew });
  }
  return { ok: true, rows };
}

function variance(vals: number[]): number {
  const n = vals.length;
  if (n < 2) return 0;
  const m = vals.reduce((a, b) => a + b, 0) / n;
  return vals.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1);
}

function computeNriStats(up1: number, down1: number, n1: number, up0: number, down0: number, n0: number) {
  const nriEvent = (up1 - down1) / n1;
  const nriNonEvent = (down0 - up0) / n0;
  const nri = nriEvent + nriNonEvent;
  const v1 = (up1 + down1) / (n1 * n1) - ((up1 - down1) ** 2) / (n1 * n1 * n1);
  const v0 = (up0 + down0) / (n0 * n0) - ((up0 - down0) ** 2) / (n0 * n0 * n0);
  const se = Math.sqrt(Math.max(0, v1 + v0));
  const z = se > 1e-15 ? nri / se : Math.abs(nri) > 1e-12 ? Math.sign(nri) * Infinity : 0;
  const p = Number.isFinite(z) ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z))))) : 0;
  return { nriEvent, nriNonEvent, nri, se, z, p };
}

export function analyzeNetReclassification(input: {
  rows: ReclassObs[];
  cutoff?: number;
  alpha?: number;
}): NetReclassResult {
  const { rows, cutoff = 0.2, alpha = 0.05 } = input;
  if (!Array.isArray(rows) || rows.length < 10) {
    return { ok: false, error: "NRI/IDI analysis requires at least 10 observations." };
  }
  if (!Number.isFinite(cutoff) || cutoff <= 0 || cutoff >= 1) {
    return { ok: false, error: "Risk cutoff must be strictly between 0 and 1." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }

  let up1C = 0, down1C = 0, up0C = 0, down0C = 0;
  let up1K = 0, down1K = 0, up0K = 0, down0K = 0;
  const d1: number[] = [];
  const d0: number[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.y !== 0 && r.y !== 1) {
      return { ok: false, error: `Row ${i + 1} outcome y must be 0 or 1.` };
    }
    if (!Number.isFinite(r.pOld) || r.pOld < 0 || r.pOld > 1 || !Number.isFinite(r.pNew) || r.pNew < 0 || r.pNew > 1) {
      return { ok: false, error: `Row ${i + 1} probabilities must be in [0, 1].` };
    }
    const diff = r.pNew - r.pOld;
    const oldCat = r.pOld >= cutoff ? 1 : 0;
    const newCat = r.pNew >= cutoff ? 1 : 0;
    if (r.y === 1) {
      d1.push(diff);
      if (diff > 1e-12) up1C++;
      else if (diff < -1e-12) down1C++;
      if (newCat > oldCat) up1K++;
      else if (newCat < oldCat) down1K++;
    } else {
      d0.push(diff);
      if (diff > 1e-12) up0C++;
      else if (diff < -1e-12) down0C++;
      if (newCat > oldCat) up0K++;
      else if (newCat < oldCat) down0K++;
    }
  }

  const events = d1.length;
  const nonEvents = d0.length;
  if (events < 2 || nonEvents < 2) {
    return { ok: false, error: "At least 2 events (y=1) and 2 non-events (y=0) are required." };
  }

  const cont = computeNriStats(up1C, down1C, events, up0C, down0C, nonEvents);
  const cat = computeNriStats(up1K, down1K, events, up0K, down0K, nonEvents);

  const meanD1 = d1.reduce((a, b) => a + b, 0) / events;
  const meanD0 = d0.reduce((a, b) => a + b, 0) / nonEvents;
  const idi = meanD1 - meanD0;
  const seIdi = Math.sqrt(variance(d1) / events + variance(d0) / nonEvents);
  const zIdi = seIdi > 1e-15 ? idi / seIdi : Math.abs(idi) > 1e-12 ? Math.sign(idi) * Infinity : 0;
  const pIdi = Number.isFinite(zIdi) ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zIdi))))) : 0;

  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));
  const fmtZ = (z: number) => (Number.isFinite(z) ? z.toFixed(3) : z > 0 ? "+Inf" : "−Inf");
  const tableData: TableData = {
    columns: ["Metric", "Estimate", "SE", "z-stat", "p-value"],
    rows: [
      ["Continuous NRI (Total)", cont.nri.toFixed(4), cont.se.toFixed(4), fmtZ(cont.z), fmtP(cont.p)],
      ["Continuous NRI (Events)", cont.nriEvent.toFixed(4), "—", "—", `up=${up1C}, down=${down1C}`],
      ["Continuous NRI (Non-Events)", cont.nriNonEvent.toFixed(4), "—", "—", `down=${down0C}, up=${up0C}`],
      [`Categorical NRI (cut=${cutoff.toFixed(2)})`, cat.nri.toFixed(4), cat.se.toFixed(4), fmtZ(cat.z), fmtP(cat.p)],
      ["IDI (Pencina 2008)", idi.toFixed(4), seIdi.toFixed(4), fmtZ(zIdi), fmtP(pIdi)],
    ],
  };

  return {
    ok: true,
    n: rows.length,
    events,
    nonEvents,
    cutoff,
    nriEventCont: cont.nriEvent,
    nriNonEventCont: cont.nriNonEvent,
    nriCont: cont.nri,
    seNriCont: cont.se,
    zNriCont: cont.z,
    pNriCont: cont.p,
    nriEventCat: cat.nriEvent,
    nriNonEventCat: cat.nriNonEvent,
    nriCat: cat.nri,
    seNriCat: cat.se,
    zNriCat: cat.z,
    pNriCat: cat.p,
    idi,
    seIdi,
    zIdi,
    pIdi,
    tableData,
  };
}
