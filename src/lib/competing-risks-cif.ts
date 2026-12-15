// Aalen–Johansen cumulative incidence for competing risks, in plain
// arithmetic (no R package): each subject contributes a time and a
// status code — 0 = censored, k ≥ 1 = the event of cause k. At every
// distinct event time τ, each cause gains S(τ−)·d_k(τ)/n(τ), where
// n(τ) is the number still at risk at τ, d_k(τ) the cause-k events at
// τ, and S the overall (any-cause) Kaplan–Meier survival just before
// τ. With a single cause this reduces exactly to 1 − KM. The stacked-
// step cumulative-incidence graph is the display of these curves.
//
// CANONICAL shared implementation (plane4 CIF dedupe, stacked on #155):
// this module is the ONE Aalen–Johansen implementation. The
// competing-risks analysis engine (#145, `src/stats/survival/
// competing-risks.ts`) currently carries its own recurrence
// (`cifAtLastEvent`) with the same oracle; at integration it deletes
// that copy and calls `cumulativeIncidenceAtLastEvent` below (exact
// replacement stated in the dedupe PR). Both oracles agree:
// (1,1)(2,2)(3,1)(4,0)(5,2)(6,1)(7,0)(8,0) → CIF₁ 0.40625, CIF₂ 0.28125.
//
// Invalid input is loud, never guessed: a non-positive or non-finite
// time, a negative or non-integer status, or no observations at all
// each throw naming the problem. All-censored input is not an error —
// it simply has no causes and no event grid.

export interface CifObservation {
  /** Follow-up time; must be finite and > 0. */
  t: number;
  /** 0 = censored, k ≥ 1 = event of cause k; must be an integer ≥ 0. */
  status: number;
}

export interface CumulativeIncidence {
  /** Distinct event times (any cause), ascending — the step grid. */
  t: number[];
  /** Sorted cause codes present (status ≥ 1); empty when all censored. */
  causes: number[];
  /** cif[k][i] is cause causes[k]'s cumulative incidence just after
   *  t[i] — aligned with `t`, one row per cause. */
  cif: number[][];
}

export function cumulativeIncidence(observations: readonly CifObservation[]): CumulativeIncidence {
  if (!observations.length) throw new Error("Cumulative incidence needs at least one observation — the table has no complete time/status rows.");
  for (const o of observations) {
    if (!Number.isFinite(o.t) || o.t <= 0)
      throw new Error(`Cumulative incidence times must be positive numbers — a row has time ${o.t}.`);
    if (!Number.isInteger(o.status) || o.status < 0)
      throw new Error(`Cumulative incidence status codes must be whole numbers (0 = censored, 1, 2, … = event causes) — a row has status ${o.status}.`);
  }
  const causes = [...new Set(observations.filter((o) => o.status > 0).map((o) => o.status))].sort((a, b) => a - b);
  if (!causes.length) return { t: [], causes: [], cif: [] };
  const eventTimes = [...new Set(observations.filter((o) => o.status > 0).map((o) => o.t))].sort((a, b) => a - b);
  // One counting pass: events per (time, cause) and subjects leaving
  // the risk set before each event time (censorings and earlier
  // events), so the sweep is O(n log n), not O(n × event times).
  const eventsAt = new Map<number, Map<number, number>>();
  const exitsAt = new Map<number, number>();
  for (const o of observations) {
    if (o.status > 0) {
      const byCause = eventsAt.get(o.t) ?? new Map<number, number>();
      byCause.set(o.status, (byCause.get(o.status) ?? 0) + 1);
      eventsAt.set(o.t, byCause);
    }
  }
  const sortedTimes = observations.map((o) => o.t).sort((a, b) => a - b);
  let exitCursor = 0;
  for (const tau of eventTimes) {
    while (exitCursor < sortedTimes.length && sortedTimes[exitCursor] < tau) exitCursor++;
    exitsAt.set(tau, exitCursor);
  }
  const cif: number[][] = causes.map(() => []);
  const current = causes.map(() => 0);
  // Overall survival just before the current event time: at τ it has
  // absorbed every earlier event time's any-cause hazard.
  let survival = 1;
  for (const tau of eventTimes) {
    const atRisk = observations.length - exitsAt.get(tau)!;
    const byCause = eventsAt.get(tau)!;
    let eventsHere = 0;
    causes.forEach((cause, k) => {
      const d = byCause.get(cause) ?? 0;
      eventsHere += d;
      current[k] += (survival * d) / atRisk;
      cif[k].push(current[k]);
    });
    survival *= 1 - eventsHere / atRisk;
  }
  return { t: eventTimes, causes, cif };
}

/**
 * Final cumulative incidence per cause — the competing-risks engine's
 * results-table quantity (#145's `cifAtLastEvent`): each cause's CIF
 * at the last event time, keyed by cause code. `causes` names the
 * table-wide cause union; a cause absent from these observations
 * (e.g. one group of a grouped analysis) reads 0, and an all-censored
 * group reads 0 for every cause — the engine's pinned per-group
 * behaviour. Omitting `causes` uses the causes present here.
 */
export function cumulativeIncidenceAtLastEvent(
  observations: readonly CifObservation[],
  causes?: readonly number[],
): Map<number, number> {
  const all = causes ?? [...new Set(observations.filter((o) => o.status > 0).map((o) => o.status))].sort((a, b) => a - b);
  const out = new Map<number, number>(all.map((k) => [k, 0]));
  if (!observations.length) return out;
  const full = cumulativeIncidence(observations);
  full.causes.forEach((cause, k) => {
    if (out.has(cause)) out.set(cause, full.cif[k].at(-1) ?? 0);
  });
  return out;
}
