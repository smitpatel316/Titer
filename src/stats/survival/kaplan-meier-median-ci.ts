// Kaplan-Meier Survival with Log-Log Pointwise CIs & Brookmeyer-Crowley Median/Quartile CIs (Roadmap S2-184).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface SurvivalRow {
  time: number;
  event: 0 | 1;
  group?: string;
}

export function parseKmMedianRows(raw: string): Result<{ rows: SurvivalRow[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "Provide at least 2 observations (time, event[, group])." };
  }
  const splitRow = (l: string) => l.split(/[,\t;]+/).map((s) => s.trim()).filter(Boolean);
  const first = splitRow(lines[0]);
  const hasHeader = first.length >= 2 && (!Number.isFinite(Number(first[0])) || !Number.isFinite(Number(first[1])));
  if (hasHeader && first.some((tok) => /^(nan|inf(inity)?)$/i.test(tok))) {
    return { ok: false, error: "Header contains invalid label (NaN/Inf)." };
  }
  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length < 2) {
    return { ok: false, error: "Provide at least 2 survival observations." };
  }
  const rows: SurvivalRow[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const toks = splitRow(dataLines[i]);
    if (toks.length < 2 || toks.length > 3) {
      return { ok: false, error: `Row ${i + 1} must have 2 or 3 columns (time, event[, group]).` };
    }
    const time = Number(toks[0]);
    const ev = Number(toks[1]);
    if (!Number.isFinite(time) || time < 0) {
      return { ok: false, error: `Row ${i + 1} time "${toks[0]}" must be a finite number >= 0.` };
    }
    if (!Number.isFinite(ev) || (ev !== 0 && ev !== 1)) {
      return { ok: false, error: `Row ${i + 1} event "${toks[1]}" must be 0 or 1.` };
    }
    let group: string | undefined;
    if (toks.length === 3) {
      if (/^(nan|inf(inity)?)$/i.test(toks[2])) {
        return { ok: false, error: `Row ${i + 1} group label "${toks[2]}" is invalid.` };
      }
      group = toks[2];
    }
    rows.push({ time, event: ev as 0 | 1, group });
  }
  return { ok: true, rows };
}

export interface KmStep {
  time: number;
  atRisk: number;
  events: number;
  censored: number;
  survival: number;
  seGreenwood: number;
  ciLo: number;
  ciHi: number;
}

export interface QuantileEstimate {
  quantile: number;
  estimate: number | null;
  ciLo: number | null;
  ciHi: number | null;
}

export interface KmGroupSummary {
  group: string;
  n: number;
  events: number;
  q25: QuantileEstimate;
  median: QuantileEstimate;
  q75: QuantileEstimate;
  steps: KmStep[];
  milestones: Array<{ time: number; atRisk: number; survival: number; ciLo: number; ciHi: number }>;
}

export interface KmMedianCiResult {
  groups: KmGroupSummary[];
  tableData: TableData;
}

const Z_95 = 1.95996398454005;

function brookmeyerCrowleyQuantile(steps: KmStep[], q: number): QuantileEstimate {
  const targetS = 1 - q;
  let estimate: number | null = null;
  let ciLo: number | null = null;
  let ciHi: number | null = null;
  for (const s of steps) {
    if (estimate === null && s.survival <= targetS + 1e-12) estimate = s.time;
    if (ciLo === null && s.ciLo <= targetS + 1e-12) ciLo = s.time;
    if (ciHi === null && s.ciHi <= targetS + 1e-12) ciHi = s.time;
  }
  return { quantile: q, estimate, ciLo, ciHi };
}

function fmtQuant(v: number | null): string {
  return v === null ? "Not reached" : v.toFixed(2);
}

function computeOneGroup(group: string, obs: SurvivalRow[], milestoneTimes: number[]): Result<KmGroupSummary> {
  const totalEvents = obs.reduce((s, r) => s + r.event, 0);
  if (totalEvents < 1) {
    return { ok: false, error: `Group "${group}" must contain at least 1 event (event = 1).` };
  }
  const sortedTimes = Array.from(new Set(obs.map((r) => r.time))).sort((a, b) => a - b);
  let atRisk = obs.length;
  let surv = 1;
  let greenwoodSum = 0;
  const steps: KmStep[] = [];

  for (const t of sortedTimes) {
    const atT = obs.filter((r) => r.time === t);
    const events = atT.filter((r) => r.event === 1).length;
    const censored = atT.length - events;
    if (events > 0) {
      surv *= (atRisk - events) / atRisk;
      if (atRisk - events > 0) {
        greenwoodSum += events / (atRisk * (atRisk - events));
      }
    }
    const seGreenwood = surv * Math.sqrt(greenwoodSum);
    let ciLo = surv;
    let ciHi = surv;
    if (surv > 0 && surv < 1 && greenwoodSum > 0) {
      const lnS = Math.log(surv);
      const seLogLog = Math.sqrt(greenwoodSum) / Math.abs(lnS);
      ciLo = Math.pow(surv, Math.exp(Z_95 * seLogLog));
      ciHi = Math.pow(surv, Math.exp(-Z_95 * seLogLog));
    } else if (surv === 0) {
      // Log-log CI is undefined at S=0; [0,0] claimed certainty. Carry the
      // previous upper bound forward (monotone, honest non-reached median CI).
      ciLo = 0;
      ciHi = steps.length > 0 ? steps[steps.length - 1].ciHi : 1;
    } else if (surv === 1) {
      // No events yet: exact-ish lower bound for zero events in atRisk.
      ciLo = Math.pow(0.05, 1 / Math.max(1, atRisk));
      ciHi = 1;
    }
    steps.push({ time: t, atRisk, events, censored, survival: surv, seGreenwood, ciLo, ciHi });
    atRisk -= atT.length;
  }

  const milestones = milestoneTimes.map((mt) => {
    const prior = steps.filter((s) => s.time <= mt);
    const last = prior[prior.length - 1];
    const remaining = obs.filter((r) => r.time >= mt).length;
    if (!last) {
      return { time: mt, atRisk: remaining, survival: 1, ciLo: 1, ciHi: 1 };
    }
    return { time: mt, atRisk: remaining, survival: last.survival, ciLo: last.ciLo, ciHi: last.ciHi };
  });

  return {
    ok: true,
    group,
    n: obs.length,
    events: totalEvents,
    q25: brookmeyerCrowleyQuantile(steps, 0.25),
    median: brookmeyerCrowleyQuantile(steps, 0.5),
    q75: brookmeyerCrowleyQuantile(steps, 0.75),
    steps,
    milestones,
  };
}

export function computeKaplanMeierMedianCi(input: {
  rows: SurvivalRow[];
  milestones?: number[];
}): Result<KmMedianCiResult> {
  const rows = input?.rows;
  if (!Array.isArray(rows) || rows.length < 2) {
    return { ok: false, error: "Provide at least 2 survival observations." };
  }
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Number.isFinite(r.time) || r.time < 0 || (r.event !== 0 && r.event !== 1)) {
      return { ok: false, error: `Invalid observation at index ${i}.` };
    }
    if (r.group !== undefined && /^(nan|inf(inity)?)$/i.test(r.group.trim())) {
      return { ok: false, error: `Invalid group label "${r.group}".` };
    }
  }
  const maxTime = Math.max(...rows.map((r) => r.time));
  const milestoneTimes = input.milestones && input.milestones.length > 0
    ? input.milestones.filter((m) => Number.isFinite(m) && m >= 0)
    : maxTime > 0
      ? [maxTime * 0.25, maxTime * 0.5, maxTime * 0.75]
      : [0];

  const grouped = new Map<string, SurvivalRow[]>();
  for (const r of rows) {
    const g = r.group?.trim() || "All";
    const arr = grouped.get(g) ?? [];
    arr.push(r);
    grouped.set(g, arr);
  }
  const groups: KmGroupSummary[] = [];
  for (const [g, obs] of grouped.entries()) {
    const res = computeOneGroup(g, obs, milestoneTimes);
    if (!res.ok) return res;
    groups.push(res);
  }

  const tableData: TableData = {
    columns: ["Group", "Metric", "Estimate", "95% CI (log-log)"],
    rows: groups.flatMap((g) => [
      [g.group, "N (events)", `${g.n} (${g.events})`, "—"],
      [g.group, "Median (Q50)", fmtQuant(g.median.estimate), `[${fmtQuant(g.median.ciLo)}, ${fmtQuant(g.median.ciHi)}]`],
      [g.group, "Q25 / Q75", `${fmtQuant(g.q25.estimate)} / ${fmtQuant(g.q75.estimate)}`, "Brookmeyer-Crowley"],
      ...g.milestones.map((m) => [
        g.group,
        `S(t=${m.time.toFixed(1)}) n=${m.atRisk}`,
        m.survival.toFixed(4),
        `[${m.ciLo.toFixed(4)}, ${m.ciHi.toFixed(4)}]`,
      ]),
    ]),
  };

  return { ok: true, groups, tableData };
}
