// Clinical Reference Intervals Panel — CLSI EP28-A3c (Roadmap S2-44).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import { normalQuantile } from "../stats/distributions";
import type { TableData } from "../store/types";
import {
  computeReferenceIntervals,
  type ReferenceIntervalResult,
} from "../stats/column/reference-intervals";

// Deterministic 125-sample healthy biomarker distribution (mean ≈ 100, SD ≈ 15)
const DEFAULT_VALUES = Array.from({ length: 125 }, (_, i) =>
  (100 + 15 * normalQuantile((i + 0.5) / 125)).toFixed(2),
).join(", ");

function parseValues(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0) return { error: "Enter at least 20 reference values." };
  const values: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = Number(tokens[i]);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tokens[i]}".` };
    values.push(n);
  }
  return values;
}

export function ReferenceIntervalsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: ReferenceIntervalResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_VALUES);
  const [excludeDixon, setExcludeDixon] = useState(false);

  const result = useMemo(() => {
    const parsed = parseValues(text);
    if ("error" in parsed) return parsed;
    return computeReferenceIntervals(parsed, { excludeDixonOutliers: excludeDixon });
  }, [text, excludeDixon]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Clinical Reference Intervals (CLSI EP28-A3c)
        </h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <input
            type="checkbox"
            data-testid="ri-exclude-dixon"
            checked={excludeDixon}
            onChange={(e) => setExcludeDixon(e.target.checked)}
          />
          <span>Exclude Dixon-Reed extremes</span>
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Reference population values (comma, space, or newline separated; n ≥ 120 for exact binomial CIs)
        </span>
        <textarea
          data-testid="ri-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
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
              <div className="text-secondary">n used</div>
              <div data-testid="ri-n" className="text-regular-strong text-primary">
                {result.nUsed}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Nonparametric 95%</div>
              <div data-testid="ri-np-range" className="text-regular-strong text-primary">
                {result.nonparametric.lower.value.toFixed(1)}–{result.nonparametric.upper.value.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Parametric 95%</div>
              <div data-testid="ri-param-range" className="text-regular-strong text-primary">
                {result.parametric.lower.value.toFixed(1)}–{result.parametric.upper.value.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Dixon-Reed Flag</div>
              <div data-testid="ri-dixon" className="text-regular-strong text-primary">
                {result.dixon.lowSuspect && result.dixon.highSuspect
                  ? "Low + High"
                  : result.dixon.lowSuspect
                    ? "Low"
                    : result.dixon.highSuspect
                      ? "High"
                      : "None"}
              </div>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <ul className="list-disc pl-4 text-secondary">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span>
              {result.boxCox
                ? `Box-Cox (λ=${result.boxCox.lambda?.toFixed(3)}): ${result.boxCox.lower.value.toFixed(1)}–${result.boxCox.upper.value.toFixed(1)}`
                : "Box-Cox unavailable"}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ri-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Reference Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
