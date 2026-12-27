// Time-Series Autocorrelation Panel (Roadmap S2-67).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAutocorrelation,
  parseNumericSeries,
} from "../stats/column/autocorrelation-suite";

const DEFAULT_SERIES =
  "1.0, 1.9, 2.7, 3.4, 3.9, 4.2, 4.3, 4.1, 3.6, 2.9, 2.1, 1.3, 0.7, 0.3, 0.2, 0.5";

export function AutocorrelationPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [seriesText, setSeriesText] = useState(DEFAULT_SERIES);
  const [maxLagText, setMaxLagText] = useState("5");

  const result = useMemo(() => {
    const parsed = parseNumericSeries(seriesText);
    if (!parsed.ok) return parsed;
    if (maxLagText.trim() === "") {
      return { ok: false as const, error: "maxLag is required." };
    }
    const maxLag = Number(maxLagText);
    return computeAutocorrelation({ series: parsed.series, maxLag });
  }, [seriesText, maxLagText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Autocorrelation (ACF/PACF), Ljung-Box &amp; Durbin-Watson
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Max Lag</span>
          <input
            data-testid="ac-lag-input"
            value={maxLagText}
            onChange={(e) => setMaxLagText(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered series / residuals (comma or space separated, n ≥ 6)</span>
        <textarea
          data-testid="ac-series-input"
          rows={3}
          value={seriesText}
          onChange={(e) => setSeriesText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="ac-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Lag-1 ACF (r₁)</div>
              <div data-testid="ac-r1" className="text-regular-strong text-primary">
                {result.lags[0].acf.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Durbin-Watson</div>
              <div data-testid="ac-dw" className="text-regular-strong text-primary">
                {result.durbinWatson.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Ljung-Box p</div>
              <div data-testid="ac-lb-p" className="text-regular-strong text-primary">
                {result.pLjungBox < 1e-4
                  ? result.pLjungBox.toExponential(2)
                  : result.pLjungBox.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="ac-verdict" className="text-regular-strong text-primary">
                {result.verdict}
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
              data-testid="ac-insert-btn"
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
