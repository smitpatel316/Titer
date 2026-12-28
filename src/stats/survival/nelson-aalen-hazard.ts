// Nelson-Aalen Cumulative Hazard & Fleming-Harrington Survival Estimator (Roadmap S2-154).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface HazardSurvivalRow {
  time: number;
  event: 0 | 1;
}

export type HazardParseResult =
  | { ok: true; rows: HazardSurvivalRow[] }
  | { ok: false; error: string };

export function parseHazardSurvivalText(text: string): HazardParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter at least 2 rows of (time, event 0/1)." };
  }

  const rows: HazardSurvivalRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (i === 0) {
      const p0 = parts[0] ?? "";
      if (!/^-?\d/.test(p0) && /[a-zA-Z]/.test(p0) && !/^(nan|inf)/i.test(p0)) {
        continue;
      }
    }
    if (parts.length < 2) {
      return { ok: false, error: `Row ${i + 1}: expected "time, event" (0 or 1).` };
    }
    const time = parseStrictFinite(parts[0]);
    const ev = parseStrictFinite(parts[1]);
    if (time === null || time < 0) {
      return { ok: false, error: `Row ${i + 1}: time must be a finite number >= 0.` };
    }
    if (ev !== 0 && ev !== 1) {
      return { ok: false, error: `Row ${i + 1}: event indicator must be 0 (censored) or 1 (event).` };
    }
    rows.push({ time, event: ev });
  }

  if (rows.length < 2) {
    return { ok: false, error: "At least 2 survival rows are required." };
  }
  return { ok: true, rows };
}

export interface NelsonAalenStep {
  time: number;
  atRisk: number;
  events: number;
  cumHazard: number;
  seHazard: number;
  ciLowH: number;
  ciHighH: number;
  survivalFh: number;
  ciLowS: number;
  ciHighS: number;
}

export type NelsonAalenResult =
  | {
      ok: true;
      totalSubjects: number;
      totalEvents: number;
      finalCumHazard: number;
      finalSurvivalFh: number;
      horizonTime: number | null;
      horizonCumHazard: number | null;
      horizonSurvivalFh: number | null;
      steps: NelsonAalenStep[];
      tableData: TableData;
    }
  | { ok: false; error: string };

const Z_95 = 1.959963984540054;

export function computeNelsonAalen(input: {
  rows: HazardSurvivalRow[];
  horizon?: number;
}): NelsonAalenResult {
  const { rows, horizon } = input;
  if (!Array.isArray(rows) || rows.length < 2) {
    return { ok: false, error: "At least 2 survival rows are required." };
  }
  if (horizon !== undefined && (!Number.isFinite(horizon) || horizon < 0)) {
    return { ok: false, error: "Horizon time must be a finite number >= 0." };
  }

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !Number.isFinite(r.time) || r.time < 0) {
      return { ok: false, error: `Row ${i + 1}: time must be finite and >= 0.` };
    }
    if (r.event !== 0 && r.event !== 1) {
      return { ok: false, error: `Row ${i + 1}: event must be 0 or 1.` };
    }
  }

  const byTime = new Map<number, { events: number; censored: number }>();
  let totalEvents = 0;
  for (const r of rows) {
    const rec = byTime.get(r.time) ?? { events: 0, censored: 0 };
    if (r.event === 1) {
      rec.events++;
      totalEvents++;
    } else {
      rec.censored++;
    }
    byTime.set(r.time, rec);
  }
  if (totalEvents === 0) {
    return { ok: false, error: "At least 1 event (event = 1) is required to estimate cumulative hazard." };
  }

  const times = [...byTime.keys()].sort((a, b) => a - b);
  if (horizon !== undefined && horizon > times[times.length - 1])
    return { ok: false, error: "Horizon is beyond the last observed time; cumulative hazard there is not identified by the data." };
  let atRisk = rows.length;
  let cumH = 0;
  let varH = 0;
  const steps: NelsonAalenStep[] = [];

  for (const t of times) {
    const rec = byTime.get(t)!;
    if (rec.events > 0) {
      cumH += rec.events / atRisk;
      varH += rec.events / (atRisk * atRisk);
      const seH = Math.sqrt(varH);
      const seLog = cumH > 0 ? seH / cumH : 0;
      const ciLowH = cumH * Math.exp(-Z_95 * seLog);
      const ciHighH = cumH * Math.exp(Z_95 * seLog);
      const survivalFh = Math.exp(-cumH);
      const ciLowS = Math.exp(-ciHighH);
      const ciHighS = Math.exp(-ciLowH);
      steps.push({
        time: t,
        atRisk,
        events: rec.events,
        cumHazard: cumH,
        seHazard: seH,
        ciLowH,
        ciHighH,
        survivalFh,
        ciLowS,
        ciHighS,
      });
    }
    atRisk -= rec.events + rec.censored;
  }

  let horizonCumHazard: number | null = null;
  let horizonSurvivalFh: number | null = null;
  if (horizon !== undefined) {
    let hVal = 0;
    for (const s of steps) {
      if (s.time <= horizon) hVal = s.cumHazard;
      else break;
    }
    horizonCumHazard = hVal;
    horizonSurvivalFh = Math.exp(-hVal);
  }

  const last = steps[steps.length - 1];
  return {
    ok: true,
    totalSubjects: rows.length,
    totalEvents,
    finalCumHazard: last.cumHazard,
    finalSurvivalFh: last.survivalFh,
    horizonTime: horizon ?? null,
    horizonCumHazard,
    horizonSurvivalFh,
    steps,
    tableData: {
      columns: ["Time", "At Risk", "Events", "H(t)", "SE(H)", "95% CI H", "S_FH(t)"],
      rows: steps.map((s) => [
        s.time.toFixed(2),
        String(s.atRisk),
        String(s.events),
        s.cumHazard.toFixed(4),
        s.seHazard.toFixed(4),
        `[${s.ciLowH.toFixed(4)}, ${s.ciHighH.toFixed(4)}]`,
        s.survivalFh.toFixed(4),
      ]),
    },
  };
}
