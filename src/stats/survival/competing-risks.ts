// Competing risks: Aalen–Johansen cumulative incidence (seq from PR #121's
// pinned remainder). A Multiple Variables table assigns its variables
// (`time`, `status`, optional `groupBy`): status 0 = censored, a positive
// whole number = the cause that subject failed from. For each cause k the
// cumulative incidence is CIF_k(t) = Σ_{u≤t} S(u−)·d_k(u)/n(u), with S the
// overall (any-cause) Kaplan–Meier estimate just before u, d_k the cause-k
// events at u and n the number at risk at u — the standard
// Aalen–Johansen estimator (Aalen & Johansen 1978; Andersen et al.,
// Statistical Models Based on Counting Processes, §III.5). Pure
// arithmetic here, no R package: the estimator is a short recurrence and
// needs no cmprsk/survival fit, so webR availability cannot gate it.
// Callable through runAnalysis, MCP (the Rust params schema lists it
// for Multiple Variables tables) and the New Analysis wizard. A
// stacked-step cumulative-incidence graph is the scoped remainder (see
// the plane2 lane G report); every data edge refuses or names itself.
import type { AnalysisOutcome, Column, StatRow, SurvivalGroupRow } from "../types";
import { levelsOf } from "../../lib/dataset";
import { missingColumn } from "../column/base";
import { labelPredictorError } from "../multiple/predictors";
import { num } from "../../lib/format";

export interface CompetingRisksParams {
  time?: string;
  status?: string;
  groupBy?: string;
}

interface CrSubject {
  time: number;
  /** 0 = censored; a positive whole number = cause code. */
  status: number;
}

interface CrGroup {
  name: string;
  subjects: CrSubject[];
}

/** The groups holding subjects, or what is wrong with the table. Mirrors
 *  `survivalGroupsByAssignment` (base.ts) minus its 1/0-code and
 *  at-least-2-groups rules: competing risks needs one or more groups and
 *  whole-number cause codes ≥ 0. */
function competingRisksGroups(
  columns: Column[],
  p: CompetingRisksParams,
): CrGroup[] | { error: string } {
  const { time, status, groupBy } = p;
  if (time === undefined)
    return { error: "Pick a time variable — run the analysis again and choose the variables." };
  if (status === undefined)
    return { error: "Pick a status variable — run the analysis again and choose the variables." };
  const timeCol = columns.find((c) => c.name === time);
  if (!timeCol) return { error: missingColumn(time) };
  if (!timeCol.values.length) return { error: `“${time}” holds no numbers yet.` };
  const statusCol = columns.find((c) => c.name === status);
  if (!statusCol) return { error: missingColumn(status) };
  if (!statusCol.values.length) return { error: `“${status}” holds no numbers yet.` };
  if (timeCol === statusCol) return { error: "The time and status variables must be different variables." };
  let groupCol: Column | undefined;
  if (groupBy !== undefined) {
    groupCol = columns.find((c) => c.name === groupBy);
    if (!groupCol) return { error: missingColumn(groupBy) };
    if (groupCol.variableType === "label")
      return { error: labelPredictorError(groupBy, "grouping variable") };
  }
  const rowsOf = (level?: string): CrSubject[] => {
    const out: CrSubject[] = [];
    for (const r of timeCol.rows) {
      if (statusCol.byRow[r] == null) continue;
      if (level !== undefined && groupCol!.cells[r]?.trim() !== level) continue;
      out.push({ time: timeCol.byRow[r]!, status: statusCol.byRow[r]! });
    }
    return out;
  };
  const levels = groupCol ? levelsOf(groupCol) : [""];
  if (groupCol && levels.length === 0)
    return { error: `“${groupBy}” holds no values — a grouping variable needs at least one level.` };
  const groups = levels
    .map((level) => ({ name: groupCol ? level : "All subjects", subjects: rowsOf(groupCol ? level : undefined) }))
    .filter((g) => g.subjects.length > 0);
  if (groups.length === 0) return { error: "No subject holds both a time and a status." };
  for (const g of groups) {
    const badTime = g.subjects.find((s) => s.time <= 0);
    if (badTime !== undefined)
      return { error: `Times must be positive — “${g.name}” holds ${num(badTime.time)}.` };
    const badCode = g.subjects.find((s) => !Number.isInteger(s.status) || s.status < 0);
    if (badCode !== undefined)
      return {
        error: `“${g.name}” holds ${num(badCode.status)} as a cause code: enter 0 for a censored subject and whole numbers 1, 2, … for the causes.`,
      };
  }
  if (!groups.some((g) => g.subjects.some((s) => s.status > 0)))
    return {
      error: "No events were recorded — every subject is censored, so there is no cumulative incidence to compute.",
    };
  return groups;
}

/** Aalen–Johansen CIF at the last event time, per cause present in
 *  `subjects` (plus `causes` from the whole table, at 0 for an absent
 *  cause). Returns final CIFs keyed by cause code. */
function cifAtLastEvent(subjects: CrSubject[], causes: number[]): Map<number, number> {
  const cif = new Map<number, number>(causes.map((k) => [k, 0]));
  const eventTimes = [...new Set(subjects.filter((s) => s.status > 0).map((s) => s.time))].sort((a, b) => a - b);
  let survival = 1;
  for (const t of eventTimes) {
    const atRisk = subjects.filter((s) => s.time >= t).length;
    if (atRisk === 0) break;
    for (const k of causes) {
      const d = subjects.filter((s) => s.time === t && s.status === k).length;
      if (d > 0) cif.set(k, (cif.get(k) ?? 0) + (survival * d) / atRisk);
    }
    const dAll = subjects.filter((s) => s.time === t && s.status > 0).length;
    survival *= 1 - dAll / atRisk;
  }
  return cif;
}

export function runCompetingRisks(columns: Column[], params: CompetingRisksParams | undefined): AnalysisOutcome {
  const p: CompetingRisksParams = params ?? {};
  const groups = competingRisksGroups(columns, p);
  if (!Array.isArray(groups)) return groups;
  const causes = [...new Set(groups.flatMap((g) => g.subjects.filter((s) => s.status > 0).map((s) => s.status)))].sort(
    (a, b) => a - b,
  );
  const grouped = p.groupBy !== undefined;
  const stats: StatRow[] = [];
  const summaries: SurvivalGroupRow[] = [];
  const silent: string[] = [];
  for (const g of groups) {
    const cif = cifAtLastEvent(g.subjects, causes);
    for (const k of causes)
      stats.push({
        label: grouped ? `Cumulative incidence, cause ${k} (${g.name})` : `Cumulative incidence, cause ${k}`,
        value: cif.get(k) ?? 0,
      });
    summaries.push({
      group: g.name,
      subjects: g.subjects.length,
      events: g.subjects.filter((s) => s.status > 0).length,
      median: null,
      low: null,
      high: null,
    });
    if (!g.subjects.some((s) => s.status > 0))
      silent.push(`“${g.name}” holds no events (every subject censored), so each of its cumulative incidences is 0.`);
  }
  const notes =
    "Cumulative incidences by the Aalen–Johansen estimator: at each event time, the overall (any-cause) survival just before it times the share of subjects at risk failing from that cause. " +
    "Each value is the incidence at the last event time; the causes' incidences and the still-event-free share sum to 1. " +
    (causes.length === 1
      ? "Only one cause was recorded, so the cumulative incidence is the complement of the Kaplan–Meier curve for that cause — there is no competing cause to separate it from. "
      : `Causes recorded: ${causes.map((k) => `cause ${k}`).join(", ")}. `) +
    silent.join(" ");
  return {
    testType: "competing-risks",
    subtitle: "Cumulative incidence (Aalen–Johansen)",
    stats,
    groups: [],
    survivalGroups: summaries,
    notes,
  };
}
