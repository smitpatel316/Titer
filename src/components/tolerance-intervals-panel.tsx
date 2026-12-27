// Statistical Tolerance Intervals Panel — ISO 16269-6 / GMP (Roadmap S2-54).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeToleranceIntervals,
  type ToleranceIntervalResult,
  type ToleranceSided,
} from "../stats/column/tolerance-intervals";

// Exact n = 10, mean = 100.0, SD = 2.0
const DEFAULT_VALUES = "97, 98, 98, 99, 100, 100, 101, 102, 102, 103";

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseValues(raw: string): number[] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0) return { error: "Enter at least 3 numeric values." };
  const nums = tokens.map(parseDecimal);
  if (nums.some((v) => !Number.isFinite(v))) {
    return { error: "All observations must be finite numbers." };
  }
  return nums;
}

export function ToleranceIntervalsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: ToleranceIntervalResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_VALUES);
  const [coverageP, setCoverageP] = useState(0.95);
  const [confidence, setConfidence] = useState(0.95);
  const [sided, setSided] = useState<ToleranceSided>("two-sided");

  const result = useMemo(() => {
    const parsed = parseValues(text);
    if ("error" in parsed) return parsed;
    return computeToleranceIntervals(parsed, { coverageP, confidence, sided });
  }, [text, coverageP, confidence, sided]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Statistical Tolerance Intervals (ISO 16269-6 / Wilks)
        </h2>
        <div className="flex flex-wrap gap-1.5">
          <select
            data-testid="ti-cov"
            value={String(coverageP)}
            onChange={(e) => setCoverageP(Number(e.target.value))}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="0.9">p = 90%</option>
            <option value="0.95">p = 95%</option>
            <option value="0.99">p = 99%</option>
          </select>
          <select
            data-testid="ti-conf"
            value={String(confidence)}
            onChange={(e) => setConfidence(Number(e.target.value))}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="0.9">90% conf</option>
            <option value="0.95">95% conf</option>
            <option value="0.99">99% conf</option>
          </select>
          <select
            data-testid="ti-sided"
            value={sided}
            onChange={(e) => setSided(e.target.value as ToleranceSided)}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="two-sided">Two-sided</option>
            <option value="upper">Upper bound</option>
            <option value="lower">Lower bound</option>
          </select>
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">Measurements (comma or space separated)</span>
        <textarea
          data-testid="ti-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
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
              <div className="text-secondary">Factor k</div>
              <div data-testid="ti-k" className="text-regular-strong text-primary">
                {result.kFactor.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Parametric Bound(s)</div>
              <div className="text-regular-strong text-primary">
                {result.paramLower !== null ? result.paramLower.toFixed(2) : "−∞"} to{" "}
                {result.paramUpper !== null ? result.paramUpper.toFixed(2) : "+∞"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wilks n_min</div>
              <div data-testid="ti-nmin" className="text-regular-strong text-primary">
                {result.npMinN}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">NP Status</div>
              <div className="text-regular-strong text-primary">
                {result.npAchieved ? "Achieved" : "Underpowered"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span>
              Mean: {result.mean.toFixed(2)} · SD: {result.sd.toFixed(2)} · n = {result.n}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ti-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Tolerance Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
