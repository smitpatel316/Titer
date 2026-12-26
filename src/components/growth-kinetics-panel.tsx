// Cell Proliferation Doubling Time & Exponential Growth/Decay Panel (Roadmap S2-15).
import { useMemo, useState } from "react";
import {
  analyzeExponentialGrowth,
  type GrowthPoint,
} from "../stats/xy/growth-kinetics";

function parseGrowthPairs(raw: string): GrowthPoint[] {
  return raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [time, value] = line.split(/[,\s;]+/).map(Number);
      return { time: time!, value: value! };
    });
}

const DEFAULT_POINTS = [
  "0, 100",
  "24, 200",
  "48, 400",
  "72, 800",
  "96, 1600",
].join("\n");

export function GrowthKineticsPanel({
  initialPoints,
  timeUnit: initialUnit = "h",
}: {
  initialPoints?: readonly GrowthPoint[];
  timeUnit?: "h" | "days" | "min";
}) {
  const [text, setText] = useState(
    initialPoints ? initialPoints.map((p) => `${p.time}, ${p.value}`).join("\n") : DEFAULT_POINTS,
  );
  const [unit, setUnit] = useState<"h" | "days" | "min">(initialUnit);

  const result = useMemo(() => analyzeExponentialGrowth(parseGrowthPairs(text)), [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Exponential Growth & Doubling Time</h2>
        <div className="flex items-center gap-2">
          {!("error" in result) && (
            <span
              data-testid="gk-direction"
              className={`rounded px-2 py-0.5 text-small-strong ${
                result.direction === "growth"
                  ? "bg-accent/15 text-accent"
                  : result.direction === "decay"
                    ? "bg-support-red/15 text-support-red"
                    : "bg-control text-secondary"
              }`}
            >
              {result.direction === "growth"
                ? "Exponential Growth"
                : result.direction === "decay"
                  ? "Exponential Decay"
                  : "Stationary"}
            </span>
          )}
          <select
            aria-label="Time unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value as "h" | "days" | "min")}
            className="h-7 rounded-md border border-separator bg-control px-2 text-small text-primary"
          >
            <option value="h">h</option>
            <option value="days">days</option>
            <option value="min">min</option>
          </select>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-small">
        <span className="text-secondary">Time, Count/OD (one pair per line)</span>
        <textarea
          rows={5}
          data-testid="gk-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
        />
      </label>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="gk-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
          <div>
            <div className="text-secondary">
              {result.direction === "decay" ? `Half-life (${unit})` : `Doubling time (${unit})`}
            </div>
            <div data-testid="gk-time-metric" className="font-mono text-primary">
              {result.direction === "decay" && result.halfLife !== null
                ? result.halfLife.toFixed(2)
                : result.doublingTime !== null
                  ? result.doublingTime.toFixed(2)
                  : "—"}
            </div>
          </div>
          <div>
            <div className="text-secondary">Rate k (1/{unit})</div>
            <div className="font-mono text-primary">{result.rateK.toFixed(4)}</div>
          </div>
          <div>
            <div className="text-secondary">Generations</div>
            <div data-testid="gk-generations" className="font-mono text-primary">
              {result.generations.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-secondary">Log R²</div>
            <div className="font-mono text-primary">{result.rSquaredLog.toFixed(5)}</div>
          </div>
        </div>
      )}
    </section>
  );
}
