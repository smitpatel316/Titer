// Extreme Value Peak-Over-Threshold GPD Panel (Roadmap S2-100).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitGpdPwm,
  parseSeries,
  parseStrictFinite,
} from "../stats/column/extreme-value-gpd-suite";

const DEFAULT_DATA =
  "1.2, 2.5, 3.1, 4.0, 5.2, 6.8, 7.5, 8.9, 9.4, 10.2, 11.5, 13.0, 14.8, 17.5, 21.0, 26.5, 35.0, 49.0, 74.0, 125.0";

export function ExtremeValueGpdPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [thresholdText, setThresholdText] = useState("10");
  const [periodText, setPeriodText] = useState("100");

  const result = useMemo(() => {
    const threshold = parseStrictFinite(thresholdText);
    const period = parseStrictFinite(periodText);
    if (threshold === null || period === null) {
      return { ok: false as const, error: "Threshold and return period must be finite numbers." };
    }
    const parsed = parseSeries(text);
    if (!parsed.ok) return parsed;
    return fitGpdPwm(parsed.values, threshold, period);
  }, [text, thresholdText, periodText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Extreme Value GPD (Peak-Over-Threshold, PWM)
        </h2>
        <div className="flex items-center gap-2 text-secondary">
          <label className="flex items-center gap-1">
            <span>Threshold u</span>
            <input
              data-testid="gpd-threshold-input"
              value={thresholdText}
              onChange={(e) => setThresholdText(e.target.value)}
              className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1">
            <span>Period T</span>
            <input
              data-testid="gpd-period-input"
              value={periodText}
              onChange={(e) => setPeriodText(e.target.value)}
              className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (n ≥ 10, at least 5 above threshold)</span>
        <textarea
          data-testid="gpd-data-input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="gpd-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Shape (ξ)</div>
              <div data-testid="gpd-xi" className="text-regular-strong text-primary">
                {result.xi.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Scale (σ)</div>
              <div data-testid="gpd-sigma" className="text-regular-strong text-primary">
                {result.sigma.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Return Level (T={result.period})</div>
              <div data-testid="gpd-rl" className="text-regular-strong text-primary">
                {result.returnLevelTarget.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Tail Regime</div>
              <div data-testid="gpd-regime" className="text-regular-strong text-primary">
                {result.tailRegime}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Exceedances: {result.nExceed}/{result.n} (ζ = {result.zeta.toFixed(3)}) · RL10/50/100
              = {result.rl10.toFixed(1)} / {result.rl50.toFixed(1)} / {result.rl100.toFixed(1)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="gpd-insert-btn"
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
