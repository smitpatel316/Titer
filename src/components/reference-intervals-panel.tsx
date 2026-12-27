// Clinical Reference Intervals Panel — CLSI EP28-A3c (Roadmap S2-44).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import { normalQuantile } from "../stats/distributions";
import type { TableData } from "../store/types";
import { computeReferenceIntervals, type ReferenceIntervalResult } from "../stats/column/reference-intervals";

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

function fmtSig(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(1);
}

export function ReferenceIntervalsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: ReferenceIntervalResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_VALUES);
  const [excludeDixon, setExcludeDixon] = useState(false);
  const [alpha, setAlpha] = useState(0.05);
  const [ciLevel, setCiLevel] = useState(0.9);

  const result = useMemo(() => {
    const parsed = parseValues(text);
    if ("error" in parsed) return parsed;
    return computeReferenceIntervals(parsed, { excludeDixonOutliers: excludeDixon, alpha, ciLevel });
  }, [text, excludeDixon, alpha, ciLevel]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Clinical Reference Intervals (CLSI EP28-A3c)</h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Interval</span>
          <select
            data-testid="ri-alpha"
            value={String(alpha)}
            onChange={(e) => setAlpha(Number(e.target.value))}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="0.05">95%</option>
            <option value="0.1">90%</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Limit CI</span>
          <select
            data-testid="ri-ci-level"
            value={String(ciLevel)}
            onChange={(e) => setCiLevel(Number(e.target.value))}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="0.9">90%</option>
            <option value="0.95">95%</option>
          </select>
        </label>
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
              <div className="text-secondary">
                Nonparametric {Math.round((1 - result.alpha) * 100)}%
                {result.nUsed < 120 ? " (n<120: prefer parametric)" : ""}
              </div>
              <div data-testid="ri-np-range" className="text-regular-strong text-primary">
                {fmtSig(result.nonparametric.lower.value)}–{fmtSig(result.nonparametric.upper.value)}
              </div>
              <div className="text-secondary">
                Limit CIs: [{fmtSig(result.nonparametric.lower.ciLow)}, {fmtSig(result.nonparametric.lower.ciHigh)}] / [
                {fmtSig(result.nonparametric.upper.ciLow)}, {fmtSig(result.nonparametric.upper.ciHigh)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Parametric {Math.round((1 - result.alpha) * 100)}%</div>
              <div data-testid="ri-param-range" className="text-regular-strong text-primary">
                {fmtSig(result.parametric.lower.value)}–{fmtSig(result.parametric.upper.value)}
              </div>
              <div className="text-secondary">
                Limit CIs: [{fmtSig(result.parametric.lower.ciLow)}, {fmtSig(result.parametric.lower.ciHigh)}] / [
                {fmtSig(result.parametric.upper.ciLow)}, {fmtSig(result.parametric.upper.ciHigh)}]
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
                ? `Box-Cox (λ=${result.boxCox.lambda?.toFixed(3)}): ${fmtSig(result.boxCox.lower.value)}–${fmtSig(result.boxCox.upper.value)}`
                : "Box-Cox unavailable (see warnings)"}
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
