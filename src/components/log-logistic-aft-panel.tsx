// Right-Censored Log-Logistic AFT Panel (Roadmap S2-139).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitLogLogisticAft,
  parseLogLogisticAftText,
} from "../stats/survival/log-logistic-aft";

const DEFAULT_ROWS = [
  "4.2, 1, 0", "5.1, 1, 0", "6.0, 1, 0", "7.3, 1, 0",
  "8.4, 0, 0", "5.8, 1, 0.5", "7.9, 1, 0.5", "9.5, 1, 0.5",
  "11.2, 0, 0.5", "9.8, 1, 1", "12.4, 1, 1", "15.1, 1, 1",
  "18.0, 0, 1", "14.5, 1, 1.5", "19.2, 1, 1.5", "22.5, 0, 1.5",
].join("\n");

export function LogLogisticAftPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);

  const result = useMemo(() => {
    const parsed = parseLogLogisticAftText(text);
    if (!parsed.ok) return parsed;
    return fitLogLogisticAft(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Log-Logistic Accelerated Failure Time (AFT)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · {result.events} events · AIC = {result.aic.toFixed(1)}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows (time, event 0/1, covariate x)</span>
        <textarea
          data-testid="llaft-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="llaft-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Accel. Factor (e^β₁)</div>
              <div data-testid="llaft-af" className="text-regular-strong text-primary">
                {result.accelerationFactor.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Shape (γ = 1/σ)</div>
              <div data-testid="llaft-shape" className="text-regular-strong text-primary">
                {result.shape.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wald z</div>
              <div className="text-regular-strong text-primary">
                {result.waldZ.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="llaft-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI [{result.afCiLow.toFixed(2)}, {result.afCiHigh.toFixed(2)}] · Baseline median {result.baselineMedian.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="llaft-insert-btn"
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
