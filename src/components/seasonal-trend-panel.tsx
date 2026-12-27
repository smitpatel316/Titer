// Seasonal–Trend Decomposition Panel (Roadmap S2-103).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  decomposeSeasonalTrend,
  parseSeries,
  parseStrictFinite,
  type DecompMode,
} from "../stats/column/seasonal-trend-decomposition";

// Exact additive trend (10 + 0.5*t) + period-4 wave ([4, -1, -4, 1]) over 16 points
const DEFAULT_DATA = Array.from({ length: 16 }, (_, t) => {
  const season = [4, -1, -4, 1][t % 4];
  return (10 + 0.5 * t + season).toFixed(1);
}).join(", ");

export function SeasonalTrendPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [periodText, setPeriodText] = useState("4");
  const [mode, setMode] = useState<DecompMode>("additive");

  const result = useMemo(() => {
    const period = parseStrictFinite(periodText);
    if (period === null) {
      return { ok: false as const, error: "Period must be an integer ≥ 2." };
    }
    const parsed = parseSeries(text);
    if (!parsed.ok) return parsed;
    return decomposeSeasonalTrend({ values: parsed.values, period, mode });
  }, [text, periodText, mode]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Seasonal–Trend Decomposition (CMA &amp; Strength Metrics)
        </h2>
        <div className="flex items-center gap-2 text-secondary">
          <label className="flex items-center gap-1">
            <span>Period</span>
            <input
              data-testid="std-period-input"
              value={periodText}
              onChange={(e) => setPeriodText(e.target.value)}
              className="w-14 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <select
            data-testid="std-mode-select"
            value={mode}
            onChange={(e) => setMode(e.target.value as DecompMode)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="additive">Additive</option>
            <option value="multiplicative">Multiplicative</option>
          </select>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Time-series observations (n ≥ 2 × period)</span>
        <textarea
          data-testid="std-data-input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="std-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Seasonal Strength (F_S)</div>
              <div data-testid="std-fs" className="text-regular-strong text-primary">
                {result.seasonalStrength.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Trend Strength (F_T)</div>
              <div data-testid="std-ft" className="text-regular-strong text-primary">
                {result.trendStrength.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Residual Lag-1 ACF</div>
              <div data-testid="std-acf1" className="text-regular-strong text-primary">
                {result.residualLag1Acf.toFixed(3)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Seasonal indices: [{result.seasonalIndices.map((v) => v.toFixed(2)).join(", ")}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="std-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
