// Left-Censored Type-I Tobit Regression Panel (Roadmap S2-117).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitTobitLeftCensored,
  parseStrictFinite,
  parseXyText,
} from "../stats/xy/tobit-censored-regression";

const DEFAULT_XY = [
  "-1.0, 3.0",
  "-0.6, 3.0",
  "-0.2, 3.0",
  "0.0, 3.0",
  "0.4, 3.0",
  "0.7, 3.1",
  "1.0, 3.6",
  "1.4, 4.0",
  "1.8, 4.8",
  "2.2, 5.2",
  "2.6, 5.9",
  "3.0, 6.4",
  "3.4, 7.2",
  "3.8, 7.6",
  "4.2, 8.3",
].join("\n");

export function TobitRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_XY);
  const [thresholdText, setThresholdText] = useState("3.0");

  const result = useMemo(() => {
    const L = parseStrictFinite(thresholdText);
    if (L === null) {
      return { ok: false as const, error: "Censoring threshold L must be a finite number." };
    }
    const parsed = parseXyText(text);
    if (!parsed.ok) return parsed;
    return fitTobitLeftCensored(parsed.xs, parsed.ys, L);
  }, [text, thresholdText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Tobit Left-Censored Regression (EM)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · censored = {result.censoredCount} ({result.censoredPct.toFixed(1)}%)
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Observations (x, y per line)</span>
          <textarea
            data-testid="tobit-data-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Left-censoring limit (L)</span>
          <input
            data-testid="tobit-threshold-input"
            value={thresholdText}
            onChange={(e) => setThresholdText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="tobit-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Tobit Slope (β1)</div>
              <div data-testid="tobit-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Naive OLS Slope</div>
              <div data-testid="tobit-ols-slope" className="text-regular-strong text-primary">
                {result.olsSlope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Scale (σ)</div>
              <div data-testid="tobit-sigma" className="text-regular-strong text-primary">
                {result.sigma.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Log-Likelihood</div>
              <div data-testid="tobit-ll" className="text-regular-strong text-primary">
                {result.logLik.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Intercept β0 = {result.intercept.toFixed(3)} · EM iters = {result.iterations}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="tobit-insert-btn"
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
