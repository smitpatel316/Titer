// Negative Binomial (NB2) MLE Panel (Roadmap S2-116).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitNegativeBinomialMle, parseCountSeries } from "../stats/column/negative-binomial-mle";

const DEFAULT_DATA =
  "0, 0, 1, 2, 1, 0, 3, 18, 25, 4, 0, 2, 12, 31, 1, 0, 7, 15, 2, 0";

export function NegativeBinomialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseCountSeries(text);
    if (!parsed.ok) return parsed;
    return fitNegativeBinomialMle(parsed.counts);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Negative Binomial (NB2) MLE &amp; Overdispersion LRT
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n}</span>}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Non-negative integer counts (n ≥ 10)</span>
        <textarea
          data-testid="nb-data-input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="nb-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean (μ)</div>
              <div data-testid="nb-mu" className="text-regular-strong text-primary">
                {result.meanMu.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Dispersion (r)</div>
              <div data-testid="nb-r" className="text-regular-strong text-primary">
                {result.dispersionR.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Var / Mean</div>
              <div data-testid="nb-ratio" className="text-regular-strong text-primary">
                {result.varToMeanRatio.toFixed(2)}×
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LRT p-value</div>
              <div data-testid="nb-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              LRT = {result.lrtStat.toFixed(2)} · Sample var = {result.sampleVar.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="nb-insert-btn"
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
