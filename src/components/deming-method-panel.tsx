// Exact Deming Method-Comparison Panel with Linnet Jackknife CIs (Roadmap S2-62).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDemingRegression,
  parseDemingPairs,
} from "../stats/xy/deming-method-suite";

const DEFAULT_PAIRS = [
  "10, 11.2",
  "20, 19.5",
  "30, 31.1",
  "40, 39.2",
  "50, 51.8",
  "60, 58.6",
  "70, 71.4",
  "80, 79.3",
].join("\n");

export function DemingMethodPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_PAIRS);
  const [lambdaText, setLambdaText] = useState("1");
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    if (lambdaText.trim() === "") {
      return { ok: false as const, error: "Error ratio λ is required." };
    }
    const parsed = parseDemingPairs(dataText);
    if (!parsed.ok) return parsed;
    return computeDemingRegression({
      pairs: parsed.pairs,
      errorRatioLambda: Number(lambdaText),
      alpha: Number(alphaText),
    });
  }, [dataText, lambdaText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Deming Method-Comparison Regression (Linnet Jackknife)
        </h2>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>λ (σ²_y/σ²_x)</span>
            <input
              data-testid="deming-lambda-input"
              value={lambdaText}
              onChange={(e) => setLambdaText(e.target.value)}
              className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <select
              data-testid="deming-alpha-select"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="0.05">0.05 (95% CI)</option>
              <option value="0.01">0.01 (99% CI)</option>
              <option value="0.10">0.10 (90% CI)</option>
            </select>
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>XY pairs (reference X, candidate Y — one pair per line)</span>
        <textarea
          data-testid="deming-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="deming-error"
          className="rounded bg-control p-2 text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope</div>
              <div data-testid="deming-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(4)}
              </div>
              <div className="text-micro text-secondary">
                [{result.slopeCi[0].toFixed(3)}, {result.slopeCi[1].toFixed(3)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Intercept</div>
              <div data-testid="deming-intercept" className="text-regular-strong text-primary">
                {result.intercept.toFixed(4)}
              </div>
              <div className="text-micro text-secondary">
                [{result.interceptCi[0].toFixed(3)}, {result.interceptCi[1].toFixed(3)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Proportional Bias</div>
              <div data-testid="deming-prop-bias" className="text-regular-strong text-primary">
                {result.proportionalBiasDetected ? "Detected" : "None"}
              </div>
              <div className="text-micro text-secondary">OLS = {result.olsSlope.toFixed(4)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Constant Bias</div>
              <div data-testid="deming-const-bias" className="text-regular-strong text-primary">
                {result.constantBiasDetected ? "Detected" : "None"}
              </div>
              <div className="text-micro text-secondary">
                RMSE = {result.orthogonalRmse.toFixed(3)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="deming-insert-btn"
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
