// Count Overdispersion Diagnostics Panel (Roadmap S2-64).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCountOverdispersion,
  parseCountVector,
} from "../stats/column/count-overdispersion";

const DEFAULT_COUNTS = "0, 0, 0, 0, 0, 0, 0, 0, 4, 5, 6, 4, 7, 5, 6, 8, 5, 4, 6, 7";

export function CountOverdispersionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [countsText, setCountsText] = useState(DEFAULT_COUNTS);

  const result = useMemo(() => {
    const parsed = parseCountVector(countsText);
    if (!parsed.ok) return parsed;
    return computeCountOverdispersion(parsed.counts);
  }, [countsText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <h2 className="text-regular-strong text-primary">
        Count Overdispersion Diagnostics (Poisson vs NB vs ZIP)
      </h2>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Non-negative integer counts (comma or space separated, n ≥ 5)</span>
        <textarea
          data-testid="co-counts-input"
          rows={3}
          value={countsText}
          onChange={(e) => setCountsText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="co-error"
          className="rounded bg-control p-2 text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Fano Factor (s²/x̄)</div>
              <div data-testid="co-fano" className="text-regular-strong text-primary">
                {result.fanoFactor.toFixed(2)}
              </div>
              <div className="text-micro text-secondary">
                p = {result.pOverdispersion < 1e-4 ? result.pOverdispersion.toExponential(1) : result.pOverdispersion.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Observed Zeros</div>
              <div data-testid="co-zero-obs" className="text-regular-strong text-primary">
                {(result.observedZeroFrac * 100).toFixed(1)}%
              </div>
              <div className="text-micro text-secondary">
                Exp Pois {(result.expectedPoissonZeroFrac * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ZIP Excess Zero (π)</div>
              <div data-testid="co-zip-pi" className="text-regular-strong text-primary">
                {result.zipPi.toFixed(3)}
              </div>
              <div className="text-micro text-secondary">λ = {result.zipLambda.toFixed(2)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Best Model (AIC)</div>
              <div data-testid="co-recommended" className="text-regular-strong text-primary">
                {result.recommendedModel}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-separator">
            <table className="w-full text-left text-micro">
              <thead className="bg-control text-secondary">
                <tr>
                  {result.tableData.columns.map((c) => (
                    <th key={c} className="px-2 py-1 font-medium">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.tableData.rows.map((row, idx) => (
                  <tr key={idx} className="border-t border-separator">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2 py-1 font-mono text-primary">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="co-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
