// Zero-Inflated Poisson (ZIP) Panel (Roadmap S2-110).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitZeroInflatedPoisson, parseCountSeries } from "../stats/column/zero-inflated-poisson";

const DEFAULT_DATA =
  "0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 3, 5, 4, 2, 3, 6, 4, 3, 5, 4, 3";

export function ZeroInflatedPoissonPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseCountSeries(text);
    if (!parsed.ok) return parsed;
    return fitZeroInflatedPoisson(parsed.counts);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Zero-Inflated Poisson (ZIP, EM &amp; Boundary LRT)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            Zeros: {result.observedZeroPct.toFixed(1)}% obs vs{" "}
            {result.expectedPoisZeroPct.toFixed(1)}% Pois
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Non-negative integer counts (n ≥ 10)</span>
        <textarea
          data-testid="zip-data-input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="zip-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Zero-Inflation (π)</div>
              <div data-testid="zip-pi" className="text-regular-strong text-primary">
                {(result.structuralZeroPi * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Poisson Rate (λ)</div>
              <div data-testid="zip-lambda" className="text-regular-strong text-primary">
                {result.poissonLambda.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LRT vs Poisson</div>
              <div data-testid="zip-lrt" className="text-regular-strong text-primary">
                {result.lrtStat.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value (boundary)</div>
              <div data-testid="zip-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.n} · Mean = {result.meanZip.toFixed(2)} · Var = {result.varZip.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="zip-insert-btn"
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
