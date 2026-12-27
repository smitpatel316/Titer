// Circular & Directional Statistics Panel (Roadmap S2-52).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runCircularStats,
  type CircularStatsResult,
  type CircularUnit,
} from "../stats/column/circular-stats";

const DEFAULT_ANGLES = "350, 355, 0, 5, 10, 358, 2, 352, 8, 0";

function parseAngles(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0) return { error: "Enter at least 3 angles." };
  const nums = tokens.map(Number);
  if (nums.some((v) => !Number.isFinite(v))) {
    return { error: "All angles must be valid finite numbers." };
  }
  return nums;
}

export function CircularStatsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: CircularStatsResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_ANGLES);
  const [unit, setUnit] = useState<CircularUnit>("degrees");

  const result = useMemo(() => {
    const parsed = parseAngles(text);
    if ("error" in parsed) return parsed;
    return runCircularStats(parsed, { unit });
  }, [text, unit]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Circular Statistics (Rayleigh, von Mises κ &amp; Circadian Mean)
        </h2>
        <select
          data-testid="cs-unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value as CircularUnit)}
          className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
        >
          <option value="degrees">Degrees (0–360)</option>
          <option value="hours24">Hours (0–24)</option>
          <option value="radians">Radians (0–2π)</option>
        </select>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">Angles / circadian phases (comma or space separated)</span>
        <textarea
          data-testid="cs-input"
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
              <div className="text-secondary">Circular Mean</div>
              <div data-testid="cs-mean" className="text-regular-strong text-primary">
                {unit === "hours24"
                  ? `${result.meanHours24.toFixed(2)} h`
                  : unit === "radians"
                    ? `${result.meanRad.toFixed(3)} rad`
                    : `${result.meanDeg.toFixed(1)}°`}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Resultant R̄</div>
              <div data-testid="cs-rbar" className="text-regular-strong text-primary">
                {result.rBar.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Rayleigh p</div>
              <div data-testid="cs-p" className="text-regular-strong text-primary">
                {result.rayleighP < 0.0001
                  ? result.rayleighP.toExponential(2)
                  : result.rayleighP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">von Mises κ</div>
              <div data-testid="cs-kappa" className="text-regular-strong text-primary">
                {result.kappa.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span>{result.directed ? "Significant unimodal directionality" : "Uniform (no significant direction)"}</span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cs-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Circular Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
