// Proportional Odds Ordinal Logistic Regression Panel (Roadmap S2-119).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitOrdinalLogistic, parseOrdinalText } from "../stats/xy/ordinal-logistic-suite";

const DEFAULT_DATA = [
  "0.0, 0", "0.2, 0", "0.5, 0", "0.8, 0", "1.0, 0", "1.2, 1",
  "1.5, 0", "1.8, 1", "2.0, 1", "2.2, 1", "2.5, 1", "2.8, 1",
  "3.0, 1", "3.2, 2", "3.5, 2", "3.8, 2", "4.0, 2", "4.5, 2",
].join("\n");

export function OrdinalLogisticPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseOrdinalText(text);
    if (!parsed.ok) return parsed;
    return fitOrdinalLogistic(parsed.xs, parsed.ys);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Ordinal Logistic Regression (Proportional Odds)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · levels = {result.levels.join(", ")}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (x, ordered integer level per line)</span>
        <textarea
          data-testid="ord-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="ord-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Odds Ratio</div>
              <div data-testid="ord-or" className="text-regular-strong text-primary">
                {result.oddsRatio.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope (β)</div>
              <div data-testid="ord-beta" className="text-regular-strong text-primary">
                {result.beta.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pseudo-R²</div>
              <div data-testid="ord-r2" className="text-regular-strong text-primary">
                {result.pseudoR2.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wald p-value</div>
              <div data-testid="ord-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Cutpoints = [{result.thresholds.map((t) => t.toFixed(2)).join(", ")}] · AIC = {result.aic.toFixed(1)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ord-insert-btn"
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
