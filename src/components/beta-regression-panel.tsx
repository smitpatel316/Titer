// Beta Regression Panel (Roadmap S2-120).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitBetaRegression, parseProportionText } from "../stats/xy/beta-regression-suite";

const DEFAULT_DATA = [
  "-2.0, 0.08",
  "-1.5, 0.12",
  "-1.0, 0.21",
  "-0.5, 0.30",
  "0.0, 0.42",
  "0.5, 0.56",
  "1.0, 0.68",
  "1.5, 0.78",
  "2.0, 0.86",
  "2.5, 0.91",
].join("\n");

export function BetaRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseProportionText(text);
    if (!parsed.ok) return parsed;
    return fitBetaRegression(parsed.xs, parsed.ys);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Beta Regression (Logit Link MLE)
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n}</span>}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (x, proportion y ∈ (0, 1) per line)</span>
        <textarea
          data-testid="beta-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="beta-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope (β1)</div>
              <div data-testid="beta-b1" className="text-regular-strong text-primary">
                {result.b1.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Precision (φ)</div>
              <div data-testid="beta-phi" className="text-regular-strong text-primary">
                {result.phi.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pseudo-R²</div>
              <div data-testid="beta-r2" className="text-regular-strong text-primary">
                {result.pseudoR2.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wald p-value</div>
              <div data-testid="beta-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Intercept β0 = {result.b0.toFixed(3)} · AIC = {result.aic.toFixed(1)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="beta-insert-btn"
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
