// Fleming-Harrington G^{rho,gamma} Weighted Log-Rank Test & MaxCombo Summary (Roadmap S2-187).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface FhRow {
  time: number;
  event: 0 | 1;
  group: string;
}

export function parseFlemingHarringtonRows(raw: string): Result<{ rows: FhRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return { ok: false, error: "Provide at least 4 observations (time, event, group)." };
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const hasHeader = first.length === 3 && (!Number.isFinite(Number(first[0])) || !Number.isFinite(Number(first[1])));
  if (hasHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) {
    return { ok: false, error: "Header contains invalid label (NaN/Inf)." };
  }
  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows: FhRow[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length !== 3) return { ok: false, error: `Row ${i + 1} must have 3 columns (time, event, group).` };
    const time = Number(toks[0]);
    const ev = Number(toks[1]);
    if (!Number.isFinite(time) || time < 0) return { ok: false, error: `Row ${i + 1} time must be finite >= 0.` };
    if (!Number.isFinite(ev) || (ev !== 0 && ev !== 1)) return { ok: false, error: `Row ${i + 1} event must be 0 or 1.` };
    if (/^(nan|inf(inity)?)$/i.test(toks[2])) return { ok: false, error: `Row ${i + 1} group label "${toks[2]}" is invalid.` };
    rows.push({ time, event: ev as 0 | 1, group: toks[2] });
  }
  const groups = new Set(rows.map((r) => r.group));
  if (groups.size !== 2) return { ok: false, error: `Expected exactly 2 groups; found ${groups.size}.` };
  return { ok: true, rows };
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

export interface FhTestStat {
  label: string;
  rho: number;
  gamma: number;
  uStat: number;
  variance: number;
  zStat: number;
  pValue: number;
}

export interface FlemingHarringtonResult {
  groupA: string;
  groupB: string;
  custom: FhTestStat;
  suite: FhTestStat[];
  maxComboAbsZ: number;
  tableData: TableData;
}

function runWeightedLogrank(
  rows: FhRow[],
  groupA: string,
  times: number[],
  rho: number,
  gamma: number,
  label: string,
): FhTestStat {
  let pooledSurvPrev = 1;
  let u = 0;
  let v = 0;
  for (const t of times) {
    const atRisk = rows.filter((r) => r.time >= t);
    const n = atRisk.length;
    const n1 = atRisk.filter((r) => r.group === groupA).length;
    const eventsAtT = rows.filter((r) => r.time === t && r.event === 1);
    const d = eventsAtT.length;
    if (d === 0 || n === 0) continue;
    const d1 = eventsAtT.filter((r) => r.group === groupA).length;
    const w = Math.pow(Math.max(0, pooledSurvPrev), rho) * Math.pow(Math.max(0, 1 - pooledSurvPrev), gamma);
    const expected1 = (n1 * d) / n;
    u += w * (d1 - expected1);
    if (n > 1) {
      const hyperVar = (n1 * (n - n1) * d * (n - d)) / (n * n * (n - 1));
      v += w * w * hyperVar;
    }
    pooledSurvPrev *= (n - d) / n;
  }
  const zStat = v > 1e-18 ? u / Math.sqrt(v) : 0;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStat)))));
  return { label, rho, gamma, uStat: u, variance: v, zStat, pValue };
}

export function computeFlemingHarringtonLogrank(input: {
  rows: FhRow[];
  rho?: number;
  gamma?: number;
}): Result<FlemingHarringtonResult> {
  const rows = input?.rows;
  const rho = input?.rho ?? 0;
  const gamma = input?.gamma ?? 1;
  if (!Array.isArray(rows) || rows.length < 4) return { ok: false, error: "Provide at least 4 survival rows." };
  if (!Number.isFinite(rho) || rho < 0 || !Number.isFinite(gamma) || gamma < 0) {
    return { ok: false, error: "Weights rho and gamma must be finite and >= 0." };
  }
  for (const r of rows) {
    if (!Number.isFinite(r.time) || r.time < 0 || (r.event !== 0 && r.event !== 1) || /^(nan|inf(inity)?)$/i.test(r.group)) {
      return { ok: false, error: "Rows must contain valid time >= 0, event in {0,1}, and group label." };
    }
  }
  const groupNames = Array.from(new Set(rows.map((r) => r.group))).sort();
  if (groupNames.length !== 2) return { ok: false, error: "Exactly 2 distinct groups are required." };
  const totalEvents = rows.reduce((s, r) => s + r.event, 0);
  if (totalEvents < 1) return { ok: false, error: "At least 1 event (event = 1) is required." };

  const times = Array.from(new Set(rows.map((r) => r.time))).sort((a, b) => a - b);
  const [groupA, groupB] = groupNames;
  const custom = runWeightedLogrank(rows, groupA, times, rho, gamma, `G(${rho},${gamma}) custom`);
  const suite = [
    runWeightedLogrank(rows, groupA, times, 0, 0, "G(0,0) Log-rank"),
    runWeightedLogrank(rows, groupA, times, 1, 0, "G(1,0) Peto-Peto early"),
    runWeightedLogrank(rows, groupA, times, 0, 1, "G(0,1) Delayed"),
    runWeightedLogrank(rows, groupA, times, 1, 1, "G(1,1) Middle"),
  ];
  const maxComboAbsZ = Math.max(...suite.map((s) => Math.abs(s.zStat)));

  const tableData: TableData = {
    columns: ["Test", "O − E (weighted)", "Z", "Two-sided p"],
    rows: [
      ...suite.map((s) => [s.label, s.uStat.toFixed(3), s.zStat.toFixed(3), s.pValue.toFixed(4)]),
      [custom.label, custom.uStat.toFixed(3), custom.zStat.toFixed(3), custom.pValue.toFixed(4)],
      ["MaxCombo max|Z|", "—", maxComboAbsZ.toFixed(3), `${groupA} vs ${groupB}`],
    ],
  };

  return { ok: true, groupA, groupB, custom, suite, maxComboAbsZ, tableData };
}
