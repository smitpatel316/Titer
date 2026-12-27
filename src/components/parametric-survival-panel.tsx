// Parametric Survival Panel: Exponential & Weibull MLE (Roadmap S2-47).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitParametricSurvival,
  type ParametricSurvivalResult,
  type SurvivalObs,
} from "../stats/survival/parametric-survival";

// Increasing-hazard Weibull sample (k ≈ 2.2) with right-censored tail
const DEFAULT_OBS = [
  "4.2, 1",
  "6.1, 1",
  "7.3, 1",
  "8.0, 1",
  "8.8, 1",
  "9.4, 1",
  "10.1, 1",
  "10.7, 1",
  "11.5, 1",
  "12.2, 1",
  "12.9, 0",
  "13.4, 0",
].join("\n");

function parseObs(raw: string): SurvivalObs[] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: time, event (1=event, 0=censored)." };
  const obs: SurvivalObs[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 2) {
      return { error: `Row ${i + 1} must have time and event (0 or 1).` };
    }
    const time = Number(tokens[0]);
    const event = Number(tokens[1]);
    if (!Number.isFinite(time) || (event !== 0 && event !== 1)) {
      return { error: `Row ${i + 1} has invalid time or event flag.` };
    }
    obs.push({ time, event: event as 0 | 1 });
  }
  return obs;
}

function fmtSig(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(2);
}

export function ParametricSurvivalPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: ParametricSurvivalResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_OBS);
  const [milestone, setMilestone] = useState("10");

  const result = useMemo(() => {
    const parsed = parseObs(text);
    if ("error" in parsed) return parsed;
    // Blank = Weibull median; a typed invalid value errors in the lib instead
    // of silently becoming the median (C14).
    return fitParametricSurvival(parsed, {
      milestoneTime: milestone.trim() === "" ? undefined : Number(milestone),
    });
  }, [text, milestone]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Parametric Survival (Exponential &amp; Weibull MLE)</h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Milestone t (blank = median)</span>
          <input
            data-testid="ps-milestone"
            value={milestone}
            onChange={(e) => setMilestone(e.target.value)}
            className="w-20 rounded border border-separator bg-control px-2 py-0.5 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Survival data (<code>time, event</code> per line; 1 = event, 0 = right-censored)
        </span>
        <textarea
          data-testid="ps-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {"error" in result ? (
        <div role="alert" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Weibull Shape (k)</div>
              <div data-testid="ps-shape" className="text-regular-strong text-primary">
                {fmtSig(result.weibullShape)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Weibull Median</div>
              <div data-testid="ps-median" className="text-regular-strong text-primary">
                {fmtSig(result.weibullMedian)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LR p (vs Exp)</div>
              <div data-testid="ps-lr-p" className="text-regular-strong text-primary">
                {!Number.isFinite(result.lrPValue)
                  ? "—"
                  : result.lrPValue < 0.0001
                    ? result.lrPValue.toExponential(2)
                    : result.lrPValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hazard Trend</div>
              <div data-testid="ps-trend" className="text-regular-strong text-primary">
                {result.hazardTrend}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              S({fmtSig(result.milestoneTime)}) Weibull:{" "}
              {Number.isFinite(result.weibullMilestoneS) ? `${(result.weibullMilestoneS * 100).toFixed(1)}%` : "—"} ·
              Exp: {(result.expMilestoneS * 100).toFixed(1)}%
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ps-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Survival Table
              </Button>
            )}
          </div>
          {result.warnings.map((w) => (
            <div key={w} className="rounded bg-control p-2 text-secondary">
              {w}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
