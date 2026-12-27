// Weighted Least Squares, Breusch-Pagan & HC3 Robust SE Panel (Roadmap S2-68).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWlsRegression,
  parseWlsPairs,
  type WlsWeighting,
} from "../stats/xy/wls-heteroscedasticity";

const DEFAULT_CALIBRATION = [
  "1, 10.2",
  "5, 51.0",
  "10, 98.5",
  "50, 512.0",
  "100, 965.0",
  "500, 5210.0",
  "1000, 10450.0",
].join("\n");

export function WlsHeteroscedasticityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CALIBRATION);
  const [weighting, setWeighting] = useState<WlsWeighting>("inv_x2");

  const result = useMemo(() => {
    const parsed = parseWlsPairs(dataText);
    if (!parsed.ok) return parsed;
    return computeWlsRegression({ pairs: parsed.pairs, weighting });
  }, [dataText, weighting]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Weighted Least Squares (1/X, 1/X², 1/Y²) &amp; HC3 / Breusch-Pagan
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Weighting</span>
          <select
            data-testid="wls-weight-select"
            value={weighting}
            onChange={(e) => setWeighting(e.target.value as WlsWeighting)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="inv_x2">1/X² (bioanalytical)</option>
            <option value="inv_x">1/X</option>
            <option value="inv_y2">1/Y²</option>
            <option value="ols">OLS (unweighted)</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>XY calibration pairs (concentration X, signal Y — one pair per line)</span>
        <textarea
          data-testid="wls-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="wls-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope</div>
              <div data-testid="wls-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(4)}
              </div>
              <div className="text-micro text-secondary">SE {result.seSlope.toFixed(4)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Intercept</div>
              <div data-testid="wls-intercept" className="text-regular-strong text-primary">
                {result.intercept.toFixed(3)}
              </div>
              <div className="text-micro text-secondary">SE {result.seIntercept.toFixed(3)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Abs % Error</div>
              <div data-testid="wls-mare" className="text-regular-strong text-primary">
                {result.meanAbsPctError !== null ? `${result.meanAbsPctError.toFixed(2)}%` : "—"}
              </div>
              <div className="text-micro text-secondary">R²w {result.r2Weighted.toFixed(4)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Breusch-Pagan p</div>
              <div data-testid="wls-bp-p" className="text-regular-strong text-primary">
                {result.bpPValue < 1e-4 ? result.bpPValue.toExponential(2) : result.bpPValue.toFixed(4)}
              </div>
              <div className="text-micro text-secondary">
                {result.heteroscedastic ? "Heteroscedastic" : "Homoscedastic"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="wls-insert-btn"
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
